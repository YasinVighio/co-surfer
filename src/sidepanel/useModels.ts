import { useCallback, useEffect, useState } from 'preact/hooks';
import type { ModelInfo, RawModel } from '@/shared/models';
import { send } from './client';

export interface ModelsState {
  models: ModelInfo[];
  defaultId: string;
  loading: boolean;
  error: string;
  // When and from which API host the list was loaded, so it is clear it comes from GitHub.
  fetchedAt?: number;
  source?: string;
  // Every entry GitHub returned, exactly as received.
  all?: RawModel[];
}

// Loads the account's models from GitHub (cached by the worker) once signed in.
export function useModels(signedIn: boolean) {
  const [state, setState] = useState<ModelsState>({ models: [], defaultId: '', loading: false, error: '' });

  const load = useCallback(
    async (refresh = false) => {
      if (!signedIn) return setState({ models: [], defaultId: '', loading: false, error: '' });
      setState((s) => ({ ...s, loading: true, error: '' }));
      const r = await send({ type: 'models.list', ...(refresh ? { refresh: true } : {}) });
      if (r.ok) {
        setState({
          models: r.data.models,
          defaultId: r.data.defaultModel,
          loading: false,
          error: '',
          fetchedAt: r.data.fetchedAt,
          ...(r.data.source ? { source: r.data.source } : {}),
          ...(r.data.all ? { all: r.data.all } : {}),
        });
      } else setState((s) => ({ ...s, loading: false, error: r.error }));
    },
    [signedIn],
  );

  useEffect(() => void load(), [load]);
  return { ...state, load };
}
