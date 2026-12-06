import { z } from 'zod';
import type { ModelInfo, RawModel } from '@/shared/models';
import type { Quota, QuotaSummary } from '@/shared/quota';
import type { UsageCall } from '@/shared/usage';
import {
  ModelError,
  type ChatMessage,
  type GenerateParams,
  type GenerateResult,
  type ModelProvider,
  type ToolCall,
} from './provider';

export const COPILOT_API = 'https://api.githubcopilot.com';
const TOKEN_EXCHANGE = 'https://api.github.com/copilot_internal/v2/token';

export interface CopilotOptions {
  token: string;
  model: string;
  integrationId: string;
  editorVersion?: string;
  apiVersion?: string;
  fetchImpl?: typeof fetch;
  // Content-free diagnostics hook (status, timing, error text). Never receives tokens or prompts.
  log?: (e: { what: string; ok: boolean; ms: number; detail: string }) => void;
  // Token counts for each completed call (reported by the service, or estimated).
  onUsage?: (u: UsageCall) => void;
}

// ---- Wire formats (parsed leniently: the service sends many nullable and extra fields) -----

const ToolCallSchema = z.object({ id: z.string(), function: z.object({ name: z.string(), arguments: z.string() }) });

const UsageSchema = z.object({ prompt_tokens: z.number().nullish(), completion_tokens: z.number().nullish() }).nullish();

const CompletionSchema = z.object({
  usage: UsageSchema,
  choices: z
    .array(z.object({ message: z.object({ content: z.string().nullish(), tool_calls: z.array(ToolCallSchema).nullish() }) }))
    .min(1),
});

const ChunkSchema = z.object({
  usage: UsageSchema,
  choices: z
    .array(
      z.object({
        delta: z
          .object({
            content: z.string().nullish(),
            tool_calls: z
              .array(
                z.object({
                  index: z.number().nullish(),
                  id: z.string().nullish(),
                  function: z.object({ name: z.string().nullish(), arguments: z.string().nullish() }).nullish(),
                }),
              )
              .nullish(),
          })
          .nullish(),
      }),
    )
    .nullish(),
});

const ModelItemSchema = z.object({
  id: z.string(),
  name: z.string().nullish(),
  vendor: z.string().nullish(),
  preview: z.boolean().nullish(),
  model_picker_enabled: z.boolean().nullish(),
  policy: z.object({ state: z.string().nullish() }).nullish(),
  capabilities: z
    .object({
      type: z.string().nullish(),
      supports: z.object({ tool_calls: z.boolean().nullish() }).nullish(),
    })
    .nullish(),
});
type ModelItem = z.infer<typeof ModelItemSchema>;

// Accepts { data: [...] }, { models: [...] }, or a bare array, and skips entries it cannot read.
function extractModelItems(json: unknown): { items: ModelItem[]; received: number; keys: string } {
  const o = json as { data?: unknown; models?: unknown } | null;
  const raw: unknown[] = Array.isArray(json) ? json : Array.isArray(o?.data) ? o.data : Array.isArray(o?.models) ? o.models : [];
  const first = raw[0];
  return {
    received: raw.length,
    keys: first && typeof first === 'object' ? Object.keys(first).slice(0, 12).join(',') : '',
    items: raw.flatMap((r) => {
      const p = ModelItemSchema.safeParse(r);
      return p.success ? [p.data] : [];
    }),
  };
}

function toWire(m: ChatMessage): Record<string, unknown> {
  if (m.role === 'tool') return { role: 'tool', tool_call_id: m.toolCallId, content: m.content };
  if (m.role === 'assistant' && m.toolCalls?.length) {
    return {
      role: 'assistant',
      content: m.content || null,
      tool_calls: m.toolCalls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: c.arguments } })),
    };
  }
  return { role: m.role, content: m.content };
}

// ---- Errors the user can act on ----------------------------------------------------------

async function describeFailure(res: Response): Promise<string> {
  let detail = '';
  try {
    const text = (await res.text()).trim();
    try {
      const json = JSON.parse(text) as { error?: { message?: string } | string; message?: string };
      detail = (typeof json.error === 'string' ? json.error : json.error?.message) ?? json.message ?? '';
    } catch {
      detail = text;
    }
  } catch {
    // No body to read.
  }
  detail = detail.replace(/\s+/g, ' ').slice(0, 200);
  const suffix = detail ? ` (${detail})` : '';
  if (res.status === 401) return `GitHub rejected your sign-in (401). Sign in again in Settings.${suffix}`;
  if (res.status === 403) return `Copilot access was denied (403). Your account may lack Copilot, or this model is disabled.${suffix}`;
  if (res.status === 404) return `The model or endpoint was not found (404).${suffix}`;
  if (res.status === 429) return `Rate limited by Copilot (429). Try again shortly.${suffix}`;
  if (res.status >= 500) return `Copilot is having problems (${res.status}). Try again shortly.${suffix}`;
  if (res.status === 400 && /model/i.test(detail)) {
    return `Copilot does not accept that model for your account (400).${suffix} Pick a different model from the list loaded from GitHub in the model picker.`;
  }
  return `The request was rejected (${res.status}).${suffix}`;
}

// A short-lived exchange (some token types need it) cached per sign-in token, in memory only.
const exchanged = new Map<string, { token: string; base: string; expiresAt: number }>();

// What GitHub says about the account's Copilot access: which API host serves it (individual,
// business, and enterprise accounts use different hosts), the plan, and whether chat is enabled.
interface AccountInfo {
  api?: string;
  plan?: string;
  chatEnabled?: boolean;
  status?: number;
}
const accounts = new Map<string, AccountInfo>();
const USER_INFO = 'https://api.github.com/copilot_internal/user';

const UserInfoSchema = z.object({
  copilot_plan: z.string().nullish(),
  chat_enabled: z.boolean().nullish(),
  endpoints: z.object({ api: z.string().nullish() }).nullish(),
});

function makeClient(opts: CopilotOptions) {
  const doFetch = opts.fetchImpl ?? fetch;
  let bearer = opts.token;
  let base = COPILOT_API;
  const cached = exchanged.get(opts.token);
  if (cached && cached.expiresAt > Date.now() + 60_000) {
    bearer = cached.token;
    base = cached.base;
  }

  const headers = () => ({
    'Content-Type': 'application/json',
    Authorization: `Bearer ${bearer}`,
    'Copilot-Integration-Id': opts.integrationId,
    ...(opts.apiVersion ? { 'X-GitHub-Api-Version': opts.apiVersion } : {}),
    'Editor-Version': opts.editorVersion || 'co-surfer/0.1.0',
    'X-Request-Id': crypto.randomUUID(),
    'Openai-Intent': 'conversation-panel',
  });

  // Asks GitHub which API host serves this account, like the official clients do. Failures are not
  // fatal: the generic host is used and the status is kept for the error message.
  async function account(): Promise<AccountInfo> {
    const known = accounts.get(opts.token);
    if (known) return known;
    const info: AccountInfo = {};
    try {
      const res = await doFetch(USER_INFO, { headers: { Authorization: `Bearer ${opts.token}`, Accept: 'application/json' } });
      info.status = res.status;
      if (res.ok) {
        const parsed = UserInfoSchema.safeParse(await res.json().catch(() => null));
        if (parsed.success) {
          if (parsed.data.endpoints?.api) info.api = parsed.data.endpoints.api.replace(/\/+$/, '');
          if (parsed.data.copilot_plan) info.plan = parsed.data.copilot_plan;
          if (typeof parsed.data.chat_enabled === 'boolean') info.chatEnabled = parsed.data.chat_enabled;
        }
      }
    } catch {
      // Network problem; the model call itself will report it.
    }
    accounts.set(opts.token, info);
    return info;
  }

  async function exchange(): Promise<boolean> {
    try {
      const res = await doFetch(TOKEN_EXCHANGE, { headers: { Authorization: `token ${opts.token}`, Accept: 'application/json' } });
      if (!res.ok) return false;
      const json = z
        .object({ token: z.string(), expires_at: z.number().nullish(), endpoints: z.object({ api: z.string().nullish() }).nullish() })
        .safeParse(await res.json().catch(() => null));
      if (!json.success) return false;
      bearer = json.data.token;
      base = json.data.endpoints?.api ?? COPILOT_API;
      exchanged.set(opts.token, { token: bearer, base, expiresAt: (json.data.expires_at ?? 0) * 1000 || Date.now() + 20 * 60_000 });
      return true;
    } catch {
      return false;
    }
  }

  // One retry through the token exchange if the API rejects the token as given.
  async function call(path: string, init: RequestInit): Promise<Response> {
    if (!cached) {
      const a = await account();
      if (a.api) base = a.api;
    }
    const attempt = () => doFetch(`${base}${path}`, { ...init, headers: headers() });
    let res: Response;
    try {
      res = await attempt();
    } catch (e) {
      if (init.signal?.aborted) throw e;
      throw new ModelError('Could not reach GitHub Copilot. Check your connection.');
    }
    if (res.status === 401 && !cached && (await exchange())) {
      try {
        res = await attempt();
      } catch (e) {
        if (init.signal?.aborted) throw e;
        throw new ModelError('Could not reach GitHub Copilot. Check your connection.');
      }
    }
    return res;
  }
  return { call, exchange, account, host: () => base };
}

// ---- Public API --------------------------------------------------------------------------

// Loads the models the signed-in account is offered, in the order GitHub returns them.
export async function listCopilotModels(opts: Omit<CopilotOptions, 'model'>): Promise<{ models: ModelInfo[]; source: string; all: RawModel[] }> {
  if (!opts.token) throw new ModelError('You are not signed in. Sign in with GitHub in Settings.');
  const started = Date.now();
  const log = (ok: boolean, detail: string) => opts.log?.({ what: 'models', ok, ms: Date.now() - started, detail });
  try {
    const client = makeClient({ ...opts, model: '' });
    // no-store: the list depends on the client identity, so a cached answer must never be reused.
    type Loaded = ReturnType<typeof extractModelItems>;
    const loadWith = async (c: ReturnType<typeof makeClient>): Promise<Loaded> => {
      const res = await c.call('/models', { method: 'GET', cache: 'no-store' });
      if (!res.ok) throw new ModelError(await describeFailure(res));
      return extractModelItems(await res.json().catch(() => null));
    };
    const mergeIn = (base: Loaded, more: Loaded): Loaded => {
      const have = new Set(base.items.map((m) => m.id));
      const extra = more.items.filter((m) => !have.has(m.id));
      return extra.length ? { ...base, items: [...base.items, ...extra], received: base.received + extra.length } : base;
    };

    let got = await loadWith(client);

    // The service can list different models depending on the API version header. Ask once more
    // without it and merge, so a model visible under either shows up.
    if (opts.apiVersion) {
      try {
        got = mergeIn(got, await loadWith(makeClient({ ...opts, apiVersion: '', model: '' })));
      } catch {
        // The first request already succeeded; this extra pass is best-effort.
      }
    }

    // Some tokens see more models through the short-lived session token; add whatever it shows.
    try {
      if (await client.exchange()) got = mergeIn(got, await loadWith(client));
    } catch {
      // Not every sign-in can use the exchange; that is fine.
    }

    const isChat = (m: ModelItem) => !m.capabilities?.type || m.capabilities.type === 'chat';
    // Nothing GitHub returns is hidden. Models GitHub says are not ready for this account stay in
    // the list with a note and sort after the usable ones, so the real IDs are always visible.
    const noteOf = (m: ModelItem): string | undefined => {
      const state = m.policy?.state;
      if (state && state !== 'enabled') return `Not enabled for your account (${state}). Turn it on at github.com/settings/copilot.`;
      if (m.model_picker_enabled === false) return 'GitHub does not offer this model in its picker.';
      return undefined;
    };
    const chat = got.items.filter((m) => isChat(m) && !/embed/i.test(m.id));
    const rows = chat.map((m) => {
      const note = noteOf(m);
      return {
        id: m.id,
        name: m.name || m.id,
        ...(m.vendor ? { vendor: m.vendor } : {}),
        tools: m.capabilities?.supports?.tool_calls === true,
        ...(m.preview ? { preview: true } : {}),
        ...(note ? { note } : {}),
      };
    });
    const models = [...rows.filter((m) => !m.note), ...rows.filter((m) => m.note)];

    // The raw list, exactly as returned, for the "all models" view in Settings.
    const all = got.items.slice(0, 300).map((m) => ({
      id: m.id.slice(0, 100),
      ...(m.name ? { name: m.name.slice(0, 100) } : {}),
      ...(m.vendor ? { vendor: m.vendor.slice(0, 60) } : {}),
      ...(m.capabilities?.type ? { type: m.capabilities.type.slice(0, 40) } : {}),
      ...(typeof m.model_picker_enabled === 'boolean' ? { picker: m.model_picker_enabled } : {}),
      ...(m.policy?.state ? { policy: m.policy.state.slice(0, 40) } : {}),
    }));

    if (!models.length) {
      const a = await client.account();
      const acct =
        a.status && a.status >= 400
          ? `GitHub does not report Copilot access for this sign-in (HTTP ${a.status}).`
          : `Account: plan ${a.plan ?? 'unknown'}, chat ${a.chatEnabled === undefined ? 'unknown' : a.chatEnabled ? 'enabled' : 'disabled'}.`;
      const why = got.received === 0 ? 'GitHub returned an empty model list for this sign-in.' : `GitHub returned ${got.received} entries but none are chat models.`;
      throw new ModelError(`${why} ${acct} Check your Copilot subscription. (fields seen: ${got.keys || 'none'})`);
    }
    const source = new URL(client.host()).host;
    const acct = await client.account();
    log(
      true,
      `${models.length} chat models from ${source} (${got.received} received, ${models.filter((m) => m.note).length} not enabled; plan ${acct.plan ?? 'unknown'}, chat ${acct.chatEnabled ?? 'unknown'}; token ${opts.token.slice(0, 4)}…)`,
    );
    return { models, source, all };
  } catch (e) {
    log(false, e instanceof Error ? e.message : 'failed');
    throw e;
  }
}

// Reads an OpenAI-style SSE body, reporting text deltas and assembling streamed tool calls.
export async function readSse(body: ReadableStream<Uint8Array>, onText?: (d: string) => void): Promise<GenerateResult> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let text = '';
  const calls = new Map<number, ToolCall>();
  let usage: GenerateResult['usage'];

  const handle = (line: string) => {
    if (!line.startsWith('data:')) return;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') return;
    let json: unknown;
    try {
      json = JSON.parse(payload);
    } catch {
      return;
    }
    const parsed = ChunkSchema.safeParse(json);
    if (!parsed.success) return;
    if (parsed.data.usage?.prompt_tokens != null) {
      usage = { promptTokens: parsed.data.usage.prompt_tokens, completionTokens: parsed.data.usage.completion_tokens ?? 0 };
    }
    for (const choice of parsed.data.choices ?? []) {
      const delta = choice.delta;
      if (!delta) continue;
      if (delta.content) {
        text += delta.content;
        onText?.(delta.content);
      }
      for (const tc of delta.tool_calls ?? []) {
        const idx = tc.index ?? 0;
        const cur = calls.get(idx) ?? { id: '', name: '', arguments: '' };
        if (tc.id) cur.id = tc.id;
        if (tc.function?.name) cur.name += tc.function.name;
        if (tc.function?.arguments) cur.arguments += tc.function.arguments;
        calls.set(idx, cur);
      }
    }
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      handle(buffer.slice(0, nl).trim());
      buffer = buffer.slice(nl + 1);
    }
  }
  handle(buffer.trim());
  const toolCalls = [...calls.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, c]) => c)
    .filter((c) => c.name)
    .map((c, i) => ({ ...c, id: c.id || `call_${i}` }));
  return { text, toolCalls, ...(usage ? { usage } : {}) };
}

export function createCopilotProvider(opts: CopilotOptions): ModelProvider {
  return {
    async generate({ system, messages, tools, signal, onText }: GenerateParams): Promise<GenerateResult> {
      if (!opts.token) throw new ModelError('You are not signed in. Sign in with GitHub in Settings.');
      if (!opts.model) throw new ModelError('No model is selected. Pick one in Settings.');
      const started = Date.now();
      const log = (ok: boolean, detail: string) => opts.log?.({ what: 'chat', ok, ms: Date.now() - started, detail: `${opts.model}: ${detail}` });

      const body = {
        model: opts.model,
        messages: [{ role: 'system', content: system }, ...messages.map(toWire)],
        ...(onText ? { stream: true, stream_options: { include_usage: true } } : {}),
        ...(tools?.length ? { tools: tools.map((t) => ({ type: 'function', function: t })) } : {}),
      };

      try {
        const res = await makeClient(opts).call('/chat/completions', { method: 'POST', body: JSON.stringify(body), ...(signal ? { signal } : {}) });
        if (!res.ok) throw new ModelError(await describeFailure(res));

        let result: GenerateResult;
        if (onText && res.body && (res.headers.get('content-type') ?? '').includes('text/event-stream')) {
          result = await readSse(res.body, onText);
        } else {
          const raw = await res.text();
          let json: unknown;
          try {
            json = JSON.parse(raw);
          } catch {
            throw new ModelError(`The model service returned something unexpected instead of JSON ("${raw.slice(0, 60).replace(/\s+/g, ' ')}"). It may be unavailable.`);
          }
          const parsed = CompletionSchema.safeParse(json);
          if (!parsed.success) throw new ModelError('The model service returned a response in an unexpected format.');
          const message = parsed.data.choices[0]!.message;
          result = {
            text: message.content ?? '',
            toolCalls: (message.tool_calls ?? []).map((c) => ({ id: c.id, name: c.function.name, arguments: c.function.arguments })),
            ...(parsed.data.usage?.prompt_tokens != null ? { usage: { promptTokens: parsed.data.usage.prompt_tokens, completionTokens: parsed.data.usage.completion_tokens ?? 0 } } : {}),
          };
          if (onText && result.text) onText(result.text);
        }
        if (!result.text && !result.toolCalls.length) throw new ModelError('The model returned an empty reply. Try again or pick another model.');
        const estimate = (chars: number) => Math.ceil(chars / 4);
        opts.onUsage?.({
          at: Date.now(),
          model: opts.model,
          prompt: result.usage?.promptTokens ?? estimate(JSON.stringify(body.messages).length + JSON.stringify(body.tools ?? []).length),
          completion: result.usage?.completionTokens ?? estimate(result.text.length + result.toolCalls.reduce((n, c) => n + c.name.length + c.arguments.length, 0)),
          estimated: !result.usage,
        });
        log(true, result.toolCalls.length ? `${result.toolCalls.length} tool call(s)` : 'reply');
        return result;
      } catch (e) {
        if (!signal?.aborted) log(false, e instanceof Error ? e.message : 'failed');
        throw e;
      }
    },
  };
}

// ---- Account allowance ----------------------------------------------------------------------

const QUOTA_LABELS: Record<string, string> = { premium_interactions: 'Premium requests', chat: 'Chat messages', completions: 'Code completions' };
const SnapshotSchema = z.object({
  entitlement: z.number().nullish(),
  remaining: z.number().nullish(),
  percent_remaining: z.number().nullish(),
  unlimited: z.boolean().nullish(),
  overage_count: z.number().nullish(),
});
const QuotaInfoSchema = z.object({
  copilot_plan: z.string().nullish(),
  quota_reset_date: z.string().nullish(),
  limited_user_reset_date: z.string().nullish(),
  quota_snapshots: z.record(z.string(), SnapshotSchema).nullish(),
  // Free-plan accounts report plain counters instead of snapshots.
  monthly_quotas: z.record(z.string(), z.number()).nullish(),
  limited_user_quotas: z.record(z.string(), z.number()).nullish(),
});

// What GitHub shows on its Copilot settings page. The endpoint is undocumented, so every field is
// optional and a missing or changed shape produces a clear error instead of wrong numbers.
export async function fetchCopilotQuota(token: string, fetchImpl: typeof fetch = fetch): Promise<QuotaSummary> {
  const res = await fetchImpl(USER_INFO, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }, cache: 'no-store' });
  if (!res.ok) {
    throw new ModelError(
      res.status === 401 || res.status === 403
        ? 'GitHub would not show the Copilot allowance for this sign-in. Sign in again with GitHub, or this account type may not expose it.'
        : `GitHub could not report the Copilot allowance (${res.status}).`,
    );
  }
  const parsed = QuotaInfoSchema.safeParse(await res.json().catch(() => null));
  if (!parsed.success) throw new ModelError('GitHub returned the Copilot allowance in an unexpected format.');
  const d = parsed.data;

  const quotas: Quota[] = Object.entries(d.quota_snapshots ?? {}).map(([id, q]) => {
    const unlimited = q.unlimited === true;
    const used = q.entitlement != null && q.remaining != null ? Math.max(0, q.entitlement - q.remaining) : undefined;
    return {
      id,
      label: QUOTA_LABELS[id] ?? id.replace(/_/g, ' '),
      unlimited,
      ...(q.entitlement != null ? { entitlement: q.entitlement } : {}),
      ...(q.remaining != null ? { remaining: q.remaining } : {}),
      ...(used !== undefined ? { used } : {}),
      ...(q.percent_remaining != null ? { percentUsed: Math.min(100, Math.max(0, 100 - q.percent_remaining)) } : {}),
      ...(q.overage_count ? { overage: q.overage_count } : {}),
    };
  });
  if (!quotas.length) {
    for (const [id, total] of Object.entries(d.monthly_quotas ?? {})) {
      const remaining = d.limited_user_quotas?.[id];
      if (remaining === undefined || total <= 0) continue;
      quotas.push({
        id,
        label: QUOTA_LABELS[id] ?? id,
        unlimited: false,
        entitlement: total,
        remaining,
        used: Math.max(0, total - remaining),
        percentUsed: Math.min(100, Math.max(0, ((total - remaining) / total) * 100)),
      });
    }
  }
  const resetDate = d.quota_reset_date ?? d.limited_user_reset_date;
  return { ...(d.copilot_plan ? { plan: d.copilot_plan } : {}), ...(resetDate ? { resetDate } : {}), quotas, fetchedAt: Date.now() };
}
