import type { ActionLogEntry } from '@/shared/tasks';

const KEY = 'actionlog';
const MAX_ENTRIES = 300;

// FR-SAF-08: a local, reviewable log. Entries describe what was done and the decision; typed values,
// file contents, and page text are never recorded.
export async function appendLog(entry: ActionLogEntry): Promise<void> {
  const all = await getLog();
  await chrome.storage.local.set({ [KEY]: [...all, entry].slice(-MAX_ENTRIES) });
}

export async function getLog(): Promise<ActionLogEntry[]> {
  return ((await chrome.storage.local.get(KEY))[KEY] as ActionLogEntry[] | undefined) ?? [];
}

export async function clearLog(): Promise<void> {
  await chrome.storage.local.remove(KEY);
}
