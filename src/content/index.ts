import { ContentRequestSchema } from '@/shared/messages';
import { clearHighlight, execute, prepare, scroll, waitFor } from './actions';
import { buildSnapshot, createRegistry, extractStructured, getSelectionText } from './snapshot';

// Content scripts snapshot pages and run a fixed set of actions only; no model logic, no secrets,
// and never any model-generated code (FR-AGT-03). Injection is idempotent: executeScript may run
// this file more than once per page.
const flag = '__coSurferContentLoaded';
const g = globalThis as unknown as Record<string, unknown>;

if (!g[flag]) {
  g[flag] = true;
  const registry = createRegistry();

  chrome.runtime.onMessage.addListener((raw, sender, sendResponse) => {
    // Only the extension's service worker may talk to us, never page scripts or other extensions.
    if (sender.id !== chrome.runtime.id || sender.tab) return false;
    const parsed = ContentRequestSchema.safeParse(raw);
    if (!parsed.success) {
      sendResponse({ ok: false, error: 'Invalid request.' });
      return false;
    }
    const req = parsed.data;
    switch (req.type) {
      case 'content.snapshot':
        sendResponse({ ok: true, data: buildSnapshot(document, req, registry) });
        return false;
      case 'content.selection':
        sendResponse({ ok: true, data: { text: getSelectionText(document) } });
        return false;
      case 'content.extract':
        sendResponse({ ok: true, data: extractStructured(document) });
        return false;
      case 'content.prepare':
        sendResponse(prepare(document, registry, req));
        return false;
      case 'content.execute': {
        const result = execute(document, registry, req);
        sendResponse(result.ok ? { ok: true, data: result.data } : result);
        // Deferred so the reply is delivered even if the action navigates away.
        if (result.ok && result.after) setTimeout(result.after, 0);
        return false;
      }
      case 'content.clear':
        clearHighlight(document);
        sendResponse({ ok: true, data: {} });
        return false;
      case 'content.scroll':
        sendResponse(scroll(document, registry, req));
        return false;
      case 'content.wait':
        void waitFor(document, req).then(sendResponse);
        return true;
    }
  });
}
