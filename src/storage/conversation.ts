import type { ChatMessage } from '@/background/model/provider';

const KEY = 'conversation';
const MAX_MESSAGES = 60;

// The history survives service worker restarts (NFR-04). Reads and writes go through storage only.
export async function loadHistory(): Promise<ChatMessage[]> {
  const stored = (await chrome.storage.local.get(KEY))[KEY];
  return Array.isArray(stored) ? (stored as ChatMessage[]) : [];
}

export async function saveHistory(history: ChatMessage[]): Promise<void> {
  await chrome.storage.local.set({ [KEY]: trimHistory(history) });
}

export async function clearHistory(): Promise<void> {
  await chrome.storage.local.remove(KEY);
}

// Drops the oldest turns but never starts mid-turn, so tool messages never lose their assistant call.
export function trimHistory(history: ChatMessage[]): ChatMessage[] {
  if (history.length <= MAX_MESSAGES) return history;
  const cut = history.length - MAX_MESSAGES;
  const firstUser = history.findIndex((m, i) => i >= cut && m.role === 'user');
  return firstUser === -1 ? history.slice(-MAX_MESSAGES) : history.slice(firstUser);
}

// After a turn finishes, bulky tool output is replaced by a stub: it is untrusted, costly, and stale.
// The short `summary` and `ok` flag stay so the timeline still shows what happened.
export function compactTurn(history: ChatMessage[], turnStart: number): ChatMessage[] {
  return history.map((m, i) => (i >= turnStart && m.role === 'tool' ? { ...m, content: '[tool result omitted]' } : m));
}
