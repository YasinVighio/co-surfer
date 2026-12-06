import type { UsageCall, UsageSummary } from '@/shared/usage';

const KEY = 'usage';
const KEEP_DAYS = 60;
const KEEP_RECENT = 50;

interface Bucket {
  calls: number;
  prompt: number;
  completion: number;
  estimated: number;
}
interface Stored {
  since: number;
  days: Record<string, Record<string, Bucket>>;
  recent: UsageCall[];
}

const dayKey = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

async function load(): Promise<Stored> {
  const s = (await chrome.storage.local.get(KEY))[KEY] as Stored | undefined;
  return s?.days && Array.isArray(s.recent) ? s : { since: Date.now(), days: {}, recent: [] };
}

// Calls can finish close together; writes are chained so none is lost.
let queue: Promise<unknown> = Promise.resolve();

export function recordUsage(call: UsageCall): Promise<void> {
  const job = queue.then(async () => {
    const s = await load();
    const day = (s.days[dayKey(call.at)] ??= {});
    const b = (day[call.model] ??= { calls: 0, prompt: 0, completion: 0, estimated: 0 });
    b.calls += 1;
    b.prompt += call.prompt;
    b.completion += call.completion;
    if (call.estimated) b.estimated += 1;
    for (const k of Object.keys(s.days).sort().slice(0, -KEEP_DAYS)) delete s.days[k];
    s.recent = [...s.recent, call].slice(-KEEP_RECENT);
    await chrome.storage.local.set({ [KEY]: s });
  });
  queue = job.catch(() => undefined);
  return job.catch(() => undefined);
}

export async function getUsage(now = Date.now()): Promise<UsageSummary> {
  const s = await load();
  const days = Array.from({ length: 14 }, (_, i) => {
    const date = dayKey(now - (13 - i) * 86_400_000);
    const buckets = Object.values(s.days[date] ?? {});
    return {
      date,
      calls: buckets.reduce((n, b) => n + b.calls, 0),
      prompt: buckets.reduce((n, b) => n + b.prompt, 0),
      completion: buckets.reduce((n, b) => n + b.completion, 0),
    };
  });
  const byModel = new Map<string, { model: string; calls: number; prompt: number; completion: number }>();
  let estimatedCalls = 0;
  for (const day of Object.values(s.days)) {
    for (const [model, b] of Object.entries(day)) {
      const m = byModel.get(model) ?? { model, calls: 0, prompt: 0, completion: 0 };
      m.calls += b.calls;
      m.prompt += b.prompt;
      m.completion += b.completion;
      estimatedCalls += b.estimated;
      byModel.set(model, m);
    }
  }
  return {
    since: s.since,
    days,
    byModel: [...byModel.values()].sort((a, b) => b.prompt + b.completion - (a.prompt + a.completion)),
    recent: s.recent.slice(-20).reverse(),
    estimatedCalls,
  };
}

export async function clearUsage(): Promise<void> {
  await chrome.storage.local.remove(KEY);
}
