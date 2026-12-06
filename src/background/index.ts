import { CHAT_PORT } from '@/shared/messages';
import { handleChatPort } from './chat';
import { registerTabListeners } from './context/tabs';
import { handleRaw } from './handler';

const isOwnPage = (sender: chrome.runtime.MessageSender) =>
  sender.id === chrome.runtime.id && !!sender.url?.startsWith(chrome.runtime.getURL(''));

// FR-COP-01: toolbar icon opens the side panel.
void chrome.sidePanel?.setPanelBehavior({ openPanelOnActionClick: true });

// Listeners are registered synchronously at top level so a restarted worker still receives events.
registerTabListeners(() => {
  chrome.runtime.sendMessage({ type: 'context.updated' }).catch(() => undefined);
});

chrome.runtime.onMessage.addListener((raw, sender, sendResponse) => {
  // Only our own extension pages may drive the worker; content scripts report the host page URL.
  if (!isOwnPage(sender)) {
    sendResponse({ ok: false, error: 'Forbidden.' });
    return false;
  }
  void handleRaw(raw).then(sendResponse);
  return true;
});

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== CHAT_PORT || !isOwnPage(port.sender ?? {})) {
    port.disconnect();
    return;
  }
  handleChatPort(port);
});
