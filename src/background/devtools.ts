import { SkillError } from '@/background/context/tabs';
import type { Settings } from '@/shared/settings';

// Browser DevTools access through chrome.debugger (an optional permission the user grants in
// Settings). It is used to read the console and network log and to move the real mouse so hover
// menus open. It never evaluates JavaScript on the page (no Runtime.evaluate); that stays banned.

interface Buffers {
  console: { level: string; text: string }[];
  requests: Map<string, { method: string; url: string; type: string; status?: number; failed?: string }>;
}

const buffers = new Map<number, Buffers>();
const IDLE_DETACH_MS = 60_000;
const timers = new Map<number, ReturnType<typeof setTimeout>>();
let listening = false;

const OFF = 'Developer tools access is off. Ask the user to turn on "Developer tools access" in Settings, Agent.';

export async function devToolsReady(settings: Settings): Promise<boolean> {
  if (!settings.devTools || typeof chrome.debugger === 'undefined') return false;
  return chrome.permissions.contains({ permissions: ['debugger'] });
}

const clip = (s: unknown, n: number) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

// Query strings often carry tokens; only the path is kept.
function safeUrl(raw: string): string {
  try {
    const u = new URL(raw);
    return `${u.origin}${u.pathname}${u.search ? '?…' : ''}`.slice(0, 200);
  } catch {
    return clip(raw, 120);
  }
}

function remoteText(a: { value?: unknown; description?: string }): string {
  return a.value !== undefined ? String(a.value) : (a.description ?? '');
}

function onEvent(source: chrome.debugger.Debuggee, method: string, params?: object): void {
  const b = source.tabId === undefined ? undefined : buffers.get(source.tabId);
  if (!b) return;
  const p = (params ?? {}) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const push = (level: string, text: string) => {
    b.console.push({ level, text: clip(text, 300) });
    if (b.console.length > 150) b.console.shift();
  };
  switch (method) {
    case 'Runtime.consoleAPICalled':
      push(p.type === 'warning' ? 'warning' : p.type === 'error' || p.type === 'assert' ? 'error' : 'log', ((p.args ?? []) as { value?: unknown; description?: string }[]).map(remoteText).join(' '));
      break;
    case 'Runtime.exceptionThrown':
      push('error', `Uncaught: ${p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? ''}`);
      break;
    case 'Log.entryAdded':
      push(p.entry?.level === 'error' ? 'error' : p.entry?.level === 'warning' ? 'warning' : 'log', `${p.entry?.text ?? ''} ${p.entry?.url ? safeUrl(p.entry.url) : ''}`);
      break;
    case 'Network.requestWillBeSent':
      b.requests.set(p.requestId, { method: p.request?.method ?? 'GET', url: safeUrl(p.request?.url ?? ''), type: p.type ?? '' });
      if (b.requests.size > 300) b.requests.delete(b.requests.keys().next().value as string);
      break;
    case 'Network.responseReceived': {
      const r = b.requests.get(p.requestId);
      if (r) r.status = p.response?.status;
      break;
    }
    case 'Network.loadingFailed': {
      const r = b.requests.get(p.requestId);
      if (r) r.failed = clip(p.errorText, 60);
      break;
    }
  }
}

function listen(): void {
  if (listening) return;
  listening = true;
  chrome.debugger.onEvent.addListener(onEvent);
  chrome.debugger.onDetach.addListener((source) => {
    if (source.tabId !== undefined) buffers.delete(source.tabId);
  });
}

function touch(tabId: number): void {
  clearTimeout(timers.get(tabId));
  timers.set(
    tabId,
    setTimeout(() => {
      buffers.delete(tabId);
      void chrome.debugger.detach({ tabId }).catch(() => undefined);
    }, IDLE_DETACH_MS),
  );
}

async function attach(tabId: number): Promise<Buffers> {
  listen();
  const existing = buffers.get(tabId);
  if (existing) {
    touch(tabId);
    return existing;
  }
  try {
    await chrome.debugger.attach({ tabId }, '1.3');
  } catch (e) {
    // After a service worker restart the tab may still be attached to us; its log just starts empty.
    if (!/already attached/i.test(String((e as Error)?.message))) {
      throw new SkillError('Could not open developer tools on this tab. Close the browser DevTools for it, or the page may not allow debugging.');
    }
  }
  const b: Buffers = { console: [], requests: new Map() };
  buffers.set(tabId, b);
  for (const method of ['Runtime.enable', 'Log.enable', 'Network.enable']) {
    await chrome.debugger.sendCommand({ tabId }, method).catch(() => undefined);
  }
  touch(tabId);
  return b;
}

export async function readConsole(settings: Settings, tabId: number, level: 'all' | 'error' | 'warning'): Promise<string> {
  if (!(await devToolsReady(settings))) throw new SkillError(OFF);
  const fresh = !buffers.has(tabId);
  const b = await attach(tabId);
  const rows = b.console.filter((m) => level === 'all' || m.level === level || (level === 'warning' && m.level === 'error'));
  const lines = rows.slice(-40).map((m) => `[${m.level}] ${m.text}`);
  const note = fresh ? '\n(Developer tools were just attached; later messages will be captured too. Reload the page or repeat the action, then call this again, to see new ones.)' : '';
  return `${lines.join('\n') || 'No console messages yet.'}${note}`;
}

export async function readNetwork(settings: Settings, tabId: number, opts: { failedOnly: boolean; filter?: string }): Promise<string> {
  if (!(await devToolsReady(settings))) throw new SkillError(OFF);
  const fresh = !buffers.has(tabId);
  const b = await attach(tabId);
  const filter = opts.filter?.toLowerCase();
  const rows = [...b.requests.values()]
    .filter((r) => !opts.failedOnly || r.failed || (r.status ?? 0) >= 400)
    .filter((r) => !filter || r.url.toLowerCase().includes(filter))
    .slice(-40)
    .map((r) => `${r.method} ${r.url} → ${r.failed ? `failed (${r.failed})` : (r.status ?? 'pending')}${r.type ? ` [${r.type}]` : ''}`);
  const note = fresh ? '\n(Developer tools were just attached; only requests from now on are captured. Repeat the action, then call this again.)' : '';
  return `${rows.join('\n') || 'No matching requests yet.'}${note}`;
}

// A real pointer move, so CSS :hover menus and hover-only buttons appear as they would for a person.
export async function moveMouse(tabId: number, x: number, y: number): Promise<void> {
  await attach(tabId);
  try {
    await chrome.debugger.sendCommand({ tabId }, 'Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  } catch {
    throw new SkillError('Could not move the mouse through developer tools.');
  }
}
