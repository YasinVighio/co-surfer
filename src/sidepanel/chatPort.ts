import {
  CHAT_PORT,
  WorkerPortMessageSchema,
  type PanelPortMessage,
  type WorkerPortMessage,
} from '@/shared/messages';

export interface ChatPort {
  send(msg: PanelPortMessage): void;
  close(): void;
}

// Connects lazily and reconnects after the service worker restarts or the port drops.
export function createChatPort(onEvent: (e: WorkerPortMessage) => void, onLost: () => void): ChatPort {
  let port: chrome.runtime.Port | null = null;

  function connect(): chrome.runtime.Port {
    const p = chrome.runtime.connect({ name: CHAT_PORT });
    p.onMessage.addListener((raw) => {
      const parsed = WorkerPortMessageSchema.safeParse(raw);
      if (parsed.success) onEvent(parsed.data);
    });
    p.onDisconnect.addListener(() => {
      if (port === p) {
        port = null;
        onLost();
      }
    });
    return p;
  }

  return {
    send(msg) {
      port ??= connect();
      port.postMessage(msg);
    },
    close() {
      const p = port;
      port = null;
      p?.disconnect();
    },
  };
}
