import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { ContextUpdatedSchema, type ContextView } from '@/shared/messages';
import { send } from './client';

const EMPTY: ContextView = { chips: [], attachments: [] };

// Keeps the chip bar in sync with the worker: after our own actions and on tab-change broadcasts
// (FR-TAB-12), which are debounced so bursts of tab events cost one refresh.
export function useContextView() {
  const [view, setView] = useState<ContextView>(EMPTY);
  const timer = useRef<number>();

  const refresh = useCallback(async () => {
    const r = await send({ type: 'context.get' });
    if (r.ok) setView(r.data);
  }, []);

  useEffect(() => {
    void refresh();
    const onMessage = (msg: unknown, sender: chrome.runtime.MessageSender) => {
      if (sender.id !== chrome.runtime.id || !ContextUpdatedSchema.safeParse(msg).success) return;
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void refresh(), 150);
    };
    chrome.runtime.onMessage.addListener(onMessage);
    window.addEventListener('focus', refresh);
    return () => {
      chrome.runtime.onMessage.removeListener(onMessage);
      window.removeEventListener('focus', refresh);
      clearTimeout(timer.current);
    };
  }, [refresh]);

  return { view, setView, refresh };
}
