import { type DiagnosticEntry } from '@/shared/diagnostics';

const KEY = 'diagnostics';
const MAX = 100;

export async function appendDiag(entry: Omit<DiagnosticEntry, 'at'> & { at?: number }): Promise<void> {
  const all = await getDiag();
  await chrome.storage.local.set({ [KEY]: [...all, { at: Date.now(), ...entry }].slice(-MAX) });
}

export async function getDiag(): Promise<DiagnosticEntry[]> {
  return ((await chrome.storage.local.get(KEY))[KEY] as DiagnosticEntry[] | undefined) ?? [];
}

export async function clearDiag(): Promise<void> {
  await chrome.storage.local.remove(KEY);
}
