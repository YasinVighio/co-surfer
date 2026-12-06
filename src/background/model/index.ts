import { recordUsage } from '@/storage/usage';
import { pickDefaultModel, type ModelInfo, type ModelList } from '@/shared/models';
import type { Settings } from '@/shared/settings';
import { appendDiag } from '@/storage/diagnostics';
import { MODELS_TTL_MS, loadCachedModels, saveModels } from '@/storage/models';
import { createCopilotProvider, listCopilotModels } from './copilot';
import type { ModelProvider } from './provider';
import { ModelError } from './provider';

const log = (e: { what: string; ok: boolean; ms: number; detail: string }) => void appendDiag(e).catch(() => undefined);

// The client identity affects which models GitHub lists, so cached lists are tied to it.
const identityOf = (s: Settings) => `${s.integrationId}|${s.editorVersion}|${s.apiVersion}`;

// Loads the account's models from GitHub, cached for a few hours. A failed refresh falls back to
// the cache so a flaky network does not take the model picker away.
export async function getModels(settings: Settings, refresh = false): Promise<ModelList> {
  const identity = identityOf(settings);
  const cached = await loadCachedModels();
  const sameIdentity = cached?.identity === identity;
  if (cached && sameIdentity && !refresh && Date.now() - cached.fetchedAt < MODELS_TTL_MS) return cached;
  try {
    const { models, source, all } = await listCopilotModels({
      token: settings.apiKey,
      integrationId: settings.integrationId,
      editorVersion: settings.editorVersion,
      apiVersion: settings.apiVersion,
      log,
    });
    const list = { models, fetchedAt: Date.now(), source, all, identity };
    await saveModels(list);
    return list;
  } catch (e) {
    if (cached && sameIdentity && !refresh) return cached;
    throw e;
  }
}

// The model for a request: the one the user picked, else their default, else the first tool-capable
// model GitHub offers. Nothing is hard-coded: if the account's models cannot be loaded and none is
// chosen, the error says so instead of silently using a built-in model.
export async function resolveModel(settings: Settings, requested?: string): Promise<string> {
  const wanted = requested || settings.model;
  if (wanted) return wanted;
  try {
    const id = pickDefaultModel((await getModels(settings)).models, '');
    if (id) return id;
  } catch (e) {
    throw new ModelError(`Could not load your models from GitHub. ${e instanceof Error ? e.message : ''} Check sign-in in Settings.`.slice(0, 480));
  }
  throw new ModelError('GitHub returned no models for your account. Check your Copilot subscription.');
}

export function createProvider(settings: Settings, requestedModel?: string): ModelProvider {
  return {
    async generate(params) {
      const model = await resolveModel(settings, requestedModel);
      return createCopilotProvider({ token: settings.apiKey, model, integrationId: settings.integrationId, editorVersion: settings.editorVersion, apiVersion: settings.apiVersion, log, onUsage: (u) => void recordUsage(u) }).generate(params);
    },
  };
}

export type { ModelInfo };
