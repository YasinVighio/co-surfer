import { checkIncludable } from '@/shared/denylist';
import {
  ContentRequestSchema,
  type ContentRequest,
  type TabChip,
  type TabFlag,
  type TabListItem,
} from '@/shared/messages';
import type { Settings } from '@/shared/settings';
import { ExtractionSchema, SnapshotSchema, type Extraction, type Snapshot } from '@/shared/snapshot';
import { z } from 'zod';

// Errors raised here are shown to the model, so messages are short and carry no page text.
export class SkillError extends Error {}

interface ManualTab {
  origin: string;
  title: string;
  url: string;
  flags: TabFlag[];
  lastReadAt?: number;
}

interface ContextState {
  manual: Record<string, ManualTab>;
}

const KEY = 'context';
// Pause after an action so the page can start reacting before we look (exported for tests).
export const timing = { settleMs: 300 };

function originOf(url: string | undefined): string {
  try {
    return new URL(url ?? '').origin;
  } catch {
    return '';
  }
}

// All access is serialized so concurrent tab events cannot overwrite each other.
let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const next = queue.then(fn);
  queue = next.catch(() => undefined);
  return next;
}

async function loadState(): Promise<ContextState> {
  const stored = (await chrome.storage.session.get(KEY))[KEY] as ContextState | undefined;
  return stored?.manual ? stored : { manual: {} };
}

// A mutator that returns `false` made no change, so nothing is written.
function withState<T>(fn: (s: ContextState) => T | Promise<T>): Promise<T> {
  return enqueue(async () => {
    const state = await loadState();
    const result = await fn(state);
    if (result !== false) await chrome.storage.session.set({ [KEY]: state });
    return result;
  });
}

const readManual = () => enqueue(async () => (await loadState()).manual);

export interface TabService {
  chips(): Promise<TabChip[]>;
  listTabs(): Promise<TabListItem[]>;
  addTabs(tabIds: number[]): Promise<{ notice?: string }>;
  removeTab(tabId: number): Promise<void>;
  resolveActiveTabId(): Promise<number>;
  readSnapshot(tabId: number): Promise<{ snapshot: Snapshot; title: string; maxChars: number }>;
  readSelection(tabId: number): Promise<string>;
  readExtraction(tabId: number): Promise<Extraction>;
  // Agent actions. Every one re-checks that the tab is included, readable, and not denylisted.
  act(tabId: number, req: ContentRequest): Promise<unknown>;
  tabInfo(tabId: number): Promise<{ origin: string; url: string; title: string }>;
  checkDestination(rawUrl: string): Promise<URL>;
  navigate(tabId: number, rawUrl: string): Promise<{ url: string; title: string }>;
  goBack(tabId: number): Promise<{ url: string; title: string }>;
  settle(tabId: number, beforeUrl: string): Promise<{ url: string; title: string; navigated: boolean }>;
  openTab(rawUrl: string): Promise<{ tabId: number; url: string; title: string; notice?: string }>;
  describeTab(tabId: number): Promise<{ origin: string; url: string; title: string }>;
  switchTab(tabId: number): Promise<void>;
  closeTab(tabId: number): Promise<void>;
  clear(): Promise<void>;
}

export function createTabService(getSettings: () => Promise<Settings>): TabService {
  const includable = (tab: chrome.tabs.Tab, s: Settings) =>
    checkIncludable({ url: tab.url, incognito: tab.incognito }, { denylist: s.denylist, allowIncognito: s.allowIncognito });

  async function liveTab(tabId: number): Promise<chrome.tabs.Tab | null> {
    try {
      return await chrome.tabs.get(tabId);
    } catch {
      return null;
    }
  }

  async function chips(): Promise<TabChip[]> {
    const s = await getSettings();
    const manual = await readManual();
    const out: TabChip[] = [];

    for (const [key, entry] of Object.entries(manual)) {
      const tabId = Number(key);
      const tab = await liveTab(tabId);
      if (!tab) {
        out.push({ tabId, title: entry.title, url: entry.url, active: false, source: 'manual', blocked: 'This tab was closed.', flags: [...new Set<TabFlag>([...entry.flags, 'closed'])] });
        continue;
      }
      const check = includable(tab, s);
      out.push({
        tabId,
        title: tab.title ?? entry.title,
        url: tab.url ?? entry.url,
        ...(tab.favIconUrl ? { favicon: tab.favIconUrl } : {}),
        active: tab.active,
        source: 'manual',
        ...(check.ok ? {} : { blocked: check.reason }),
        flags: entry.flags,
        ...(entry.lastReadAt ? { lastReadAt: entry.lastReadAt } : {}),
      });
    }

    if (s.includeActiveTab) {
      const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (active?.id !== undefined && !(String(active.id) in manual)) {
        const check = includable(active, s);
        out.unshift({
          tabId: active.id,
          title: active.title ?? '',
          url: active.url ?? '',
          ...(active.favIconUrl ? { favicon: active.favIconUrl } : {}),
          active: true,
          source: 'active',
          ...(check.ok ? {} : { blocked: check.reason }),
          flags: [],
        });
      }
    }
    return out;
  }

  async function listTabs(): Promise<TabListItem[]> {
    const s = await getSettings();
    const manualIds = new Set(Object.keys(await readManual()).map(Number));
    const tabs = await chrome.tabs.query({ currentWindow: true });
    return tabs
      .filter((t) => t.id !== undefined)
      .map((t) => {
        const check = includable(t, s);
        return {
          tabId: t.id!,
          title: t.title ?? '',
          url: t.url ?? '',
          ...(t.favIconUrl ? { favicon: t.favIconUrl } : {}),
          active: t.active,
          included: manualIds.has(t.id!) || (s.includeActiveTab && t.active),
          ...(check.ok ? {} : { blocked: check.reason }),
        };
      });
  }

  // FR-TAB-08: budget on the number of included tabs.
  async function addTabs(tabIds: number[]): Promise<{ notice?: string }> {
    const s = await getSettings();
    let notice: string | undefined;
    for (const tabId of tabIds) {
      const tab = await liveTab(tabId);
      if (!tab) continue;
      const check = includable(tab, s);
      if (!check.ok) {
        notice ??= check.reason;
        continue;
      }
      const current = (await chips()).filter((c) => !c.blocked && c.tabId !== tabId);
      if (current.length >= s.maxTabs) {
        notice = `You can include up to ${s.maxTabs} tabs. Remove one first.`;
        break;
      }
      await withState((st) => {
        st.manual[String(tabId)] = { origin: originOf(tab.url), title: tab.title ?? '', url: tab.url ?? '', flags: [] };
      });
    }
    return notice ? { notice } : {};
  }

  async function removeTab(tabId: number): Promise<void> {
    await withState((st) => {
      delete st.manual[String(tabId)];
    });
  }

  async function includedChip(tabId: number): Promise<TabChip> {
    const chip = (await chips()).find((c) => c.tabId === tabId);
    if (!chip) throw new SkillError('That tab is not in context. Ask the user to include it.');
    if (chip.blocked) throw new SkillError(chip.blocked);
    return chip;
  }

  async function resolveActiveTabId(): Promise<number> {
    const active = (await chips()).find((c) => c.active);
    if (!active) throw new SkillError('The active tab is not in context. Ask the user to include it.');
    if (active.blocked) throw new SkillError(active.blocked);
    return active.tabId;
  }

  async function ask(tabId: number, req: ContentRequest): Promise<unknown> {
    ContentRequestSchema.parse(req);
    let res: { ok?: boolean; data?: unknown; error?: unknown } | undefined;
    try {
      await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
      res = (await chrome.tabs.sendMessage(tabId, req)) as typeof res;
    } catch {
      throw new SkillError('Could not reach this tab. It may be loading or restricted; try again.');
    }
    if (res?.ok) return res.data;
    // Errors from our own content script are fixed strings, so they are safe to pass on.
    if (typeof res?.error === 'string') throw new SkillError(res.error.slice(0, 300));
    throw new SkillError('Could not read this tab. It may be loading or restricted; try again.');
  }

  async function readSnapshot(tabId: number): Promise<{ snapshot: Snapshot; title: string; maxChars: number }> {
    const chip = await includedChip(tabId);
    const s = await getSettings();
    // snapshotMaxChars caps the whole snapshot sent per tab; page text gets most of it (FR-TAB-08).
    const raw = await ask(tabId, { type: 'content.snapshot', maxTextChars: Math.max(500, Math.floor(s.snapshotMaxChars * 0.45)), maxElements: 250 });
    const parsed = SnapshotSchema.safeParse(raw);
    if (!parsed.success) throw new SkillError('The page returned an unreadable snapshot.');
    // Reading re-syncs a navigated or reloaded tab (FR-TAB-10).
    await withState((st) => {
      const entry = st.manual[String(tabId)];
      if (entry) {
        entry.origin = originOf(parsed.data.url);
        entry.flags = entry.flags.filter((f) => f === 'closed');
        entry.lastReadAt = Date.now();
      }
    });
    return { snapshot: parsed.data, title: chip.title, maxChars: s.snapshotMaxChars };
  }

  async function readSelection(tabId: number): Promise<string> {
    await includedChip(tabId);
    const parsed = z.object({ text: z.string().max(5000) }).safeParse(await ask(tabId, { type: 'content.selection' }));
    if (!parsed.success) throw new SkillError('Could not read the selection.');
    return parsed.data.text;
  }

  async function readExtraction(tabId: number): Promise<Extraction> {
    await includedChip(tabId);
    const parsed = ExtractionSchema.safeParse(await ask(tabId, { type: 'content.extract' }));
    if (!parsed.success) throw new SkillError('Could not extract data from this page.');
    return parsed.data;
  }

  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  async function waitComplete(tabId: number, ms: number): Promise<void> {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const tab = await liveTab(tabId);
      if (!tab || tab.status !== 'loading') return;
      await sleep(100);
    }
  }

  async function checkDestination(rawUrl: string): Promise<URL> {
    let url: URL;
    try {
      url = new URL(rawUrl);
    } catch {
      throw new SkillError('That is not a valid URL. Use a full http(s) address.');
    }
    const s = await getSettings();
    const check = checkIncludable({ url: url.href, incognito: false }, { denylist: s.denylist, allowIncognito: true });
    if (!check.ok) throw new SkillError(check.reason);
    return url;
  }

  async function info(tabId: number): Promise<{ url: string; title: string }> {
    const tab = await liveTab(tabId);
    return { url: tab?.url ?? '', title: tab?.title ?? '' };
  }

  async function act(tabId: number, req: ContentRequest): Promise<unknown> {
    await includedChip(tabId);
    return ask(tabId, req);
  }

  async function tabInfo(tabId: number) {
    const chip = await includedChip(tabId);
    return { origin: originOf(chip.url), url: chip.url, title: chip.title };
  }

  // FR-AGT-05: give the page a moment to react, wait for loading to finish, then report what changed.
  async function settle(tabId: number, beforeUrl: string) {
    await sleep(timing.settleMs);
    await waitComplete(tabId, 8000);
    const now = await info(tabId);
    return { ...now, navigated: now.url !== beforeUrl };
  }

  async function navigate(tabId: number, rawUrl: string) {
    await includedChip(tabId);
    const url = await checkDestination(rawUrl);
    await chrome.tabs.update(tabId, { url: url.href });
    await sleep(timing.settleMs);
    await waitComplete(tabId, 15_000);
    return info(tabId);
  }

  async function goBack(tabId: number) {
    await includedChip(tabId);
    try {
      await chrome.tabs.goBack(tabId);
    } catch {
      throw new SkillError('There is no earlier page to go back to.');
    }
    await sleep(timing.settleMs);
    await waitComplete(tabId, 15_000);
    return info(tabId);
  }

  async function openTab(rawUrl: string) {
    const url = await checkDestination(rawUrl);
    const tab = await chrome.tabs.create({ url: url.href, active: false });
    if (tab.id === undefined) throw new SkillError('Could not open a new tab.');
    await sleep(timing.settleMs);
    await waitComplete(tab.id, 15_000);
    // A tab the agent opens joins the context so it can be read (subject to the tab budget).
    const { notice } = await addTabs([tab.id]);
    const now = await info(tab.id);
    return { tabId: tab.id, ...now, ...(notice ? { notice } : {}) };
  }

  async function describeTab(tabId: number) {
    const tab = await liveTab(tabId);
    if (!tab) throw new SkillError('No such tab.');
    return { origin: originOf(tab.url), url: tab.url ?? '', title: tab.title ?? '' };
  }

  async function switchTab(tabId: number) {
    const tab = await liveTab(tabId);
    if (!tab) throw new SkillError('No such tab.');
    await chrome.tabs.update(tabId, { active: true });
    if (tab.windowId !== undefined) await chrome.windows.update(tab.windowId, { focused: true });
  }

  async function closeTab(tabId: number) {
    if (!(await liveTab(tabId))) throw new SkillError('No such tab.');
    await chrome.tabs.remove(tabId);
    await withState((st) => {
      const entry = st.manual[String(tabId)];
      if (!entry) return false;
      if (!entry.flags.includes('closed')) entry.flags.push('closed');
      return true;
    });
  }

  return {
    chips,
    listTabs,
    addTabs,
    removeTab,
    resolveActiveTabId,
    readSnapshot,
    readSelection,
    readExtraction,
    act,
    tabInfo,
    checkDestination,
    navigate,
    goBack,
    settle,
    openTab,
    describeTab,
    switchTab,
    closeTab,
    clear: () => withState((st) => void (st.manual = {})),
  };
}

// Tab events keep manual chips honest: navigation across origins, reloads, discards, and closes
// are flagged (FR-TAB-10, FR-TAB-12). Registered at worker top level so restarts still receive them.
export function registerTabListeners(onChange: () => void): void {
  chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
    void withState((st) => {
      const entry = st.manual[String(tabId)];
      if (!entry) return false;
      const add = (f: TabFlag) => {
        if (!entry.flags.includes(f)) entry.flags.push(f);
      };
      if (info.url) {
        if (entry.origin && originOf(info.url) !== entry.origin) add('navigated');
        entry.url = info.url;
      }
      if (tab.title) entry.title = tab.title;
      if (info.status === 'loading' && !info.url) add('reloaded');
      if (info.discarded) add('discarded');
      return true;
    }).then(() => onChange());
  });
  chrome.tabs.onRemoved.addListener((tabId) => {
    void withState((st) => {
      const entry = st.manual[String(tabId)];
      if (!entry) return false;
      if (!entry.flags.includes('closed')) entry.flags.push('closed');
      return true;
    }).then(() => onChange());
  });
  chrome.tabs.onActivated.addListener(() => onChange());
}
