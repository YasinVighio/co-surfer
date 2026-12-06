import type { Allowance } from '@/shared/tasks';

const KEY = 'allowances';
export const ALLOWANCE_MS = 15 * 60 * 1000;

// FR-SAF-03: scoped to a site and an action kind, expiring, listed, and revocable.
export async function listAllowances(now = Date.now()): Promise<Allowance[]> {
  const all = ((await chrome.storage.local.get(KEY))[KEY] as Allowance[] | undefined) ?? [];
  const live = all.filter((a) => a.expiresAt > now);
  if (live.length !== all.length) await chrome.storage.local.set({ [KEY]: live });
  return live;
}

export async function addAllowance(origin: string, skill: string, now = Date.now()): Promise<void> {
  const live = await listAllowances(now);
  const rest = live.filter((a) => !(a.origin === origin && a.skill === skill));
  await chrome.storage.local.set({ [KEY]: [...rest, { id: crypto.randomUUID(), origin, skill, expiresAt: now + ALLOWANCE_MS }] });
}

export async function revokeAllowance(id: string): Promise<Allowance[]> {
  const live = (await listAllowances()).filter((a) => a.id !== id);
  await chrome.storage.local.set({ [KEY]: live });
  return live;
}
