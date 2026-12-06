import { DEFAULT_SETTINGS, SettingsSchema, type Settings, type SettingsUpdate } from '@/shared/settings';

const KEY = 'settings';
// The snapshot budget used to default to this; stored copies of the old default follow the new one.
const OLD_SNAPSHOT_DEFAULTS = new Set([12_000, 24_000]);
// A default saved from an earlier version that is not a real Copilot model ID is cleared, so the
// default follows what GitHub actually offers.
const NOT_REAL_MODEL_IDS = new Set(['claude-sonnet-5.5', 'claude-haiku-5.5', 'gemini-4-argon', 'gemini-4-hydrogen']);

// Settings and the API key live only in chrome.storage.local (never sync). Each stored value is
// checked on its own, so one invalid or outdated value falls back to its default without wiping
// the others (such as the sign-in token).
export async function loadSettings(): Promise<Settings> {
  const stored = ((await chrome.storage.local.get(KEY))[KEY] ?? {}) as Record<string, unknown>;
  if (OLD_SNAPSHOT_DEFAULTS.has(Number(stored.snapshotMaxChars))) delete stored.snapshotMaxChars;
  if (stored.integrationId === 'vscode-chat') delete stored.integrationId;
  if (NOT_REAL_MODEL_IDS.has(String(stored.model))) stored.model = '';
  const merged: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
    if (!(key in stored)) continue;
    if (SettingsSchema.shape[key].safeParse(stored[key]).success) merged[key] = stored[key];
  }
  return SettingsSchema.parse(merged);
}

export async function updateSettings(update: SettingsUpdate): Promise<Settings> {
  const next = SettingsSchema.parse({ ...(await loadSettings()), ...update });
  await chrome.storage.local.set({ [KEY]: next });
  return next;
}
