import { ContentRequestSchema } from '@/shared/messages';
import { clearHighlight, execute, prepare, resolve, scroll, waitFor } from './actions';
import { inspectElement, searchSource } from './search';
import { buildSnapshot, createRegistry, extractStructured, getSelectionText, isVisible } from './snapshot';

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
      case 'content.search':
        sendResponse({ ok: true, data: searchSource(document, registry, req.query, req.max) });
        return false;
      case 'content.inspect': {
        const r = resolve(registry, req.elementId);
        sendResponse('error' in r ? { ok: false, error: r.error } : { ok: true, data: { text: inspectElement(document, registry, r.el) } });
        return false;
      }
      case 'content.locate': {
        const r = resolve(registry, req.elementId);
        if ('error' in r) {
          sendResponse({ ok: false, error: r.error });
          return false;
        }
        if (!isVisible(r.el)) {
          sendResponse({ ok: false, error: 'That element is hidden; reveal it first.' });
          return false;
        }
        r.el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' as ScrollBehavior });
        const b = r.el.getBoundingClientRect();
        sendResponse({ ok: true, data: { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) } });
        return false;
      }
      case 'content.scroll':
        sendResponse(scroll(document, registry, req));
        return false;
      case 'content.wait':
        void waitFor(document, req).then(sendResponse);
        return true;
    }
  });
}
