import { ModelListSchema, type ModelList } from '@/shared/models';

const KEY = 'models';
export const MODELS_TTL_MS = 6 * 60 * 60 * 1000;

export async function loadCachedModels(): Promise<ModelList | null> {
  const parsed = ModelListSchema.safeParse((await chrome.storage.local.get(KEY))[KEY]);
  return parsed.success ? parsed.data : null;
}

export async function saveModels(list: ModelList): Promise<void> {
  await chrome.storage.local.set({ [KEY]: list });
}

export async function clearModels(): Promise<void> {
  await chrome.storage.local.remove(KEY);
}
