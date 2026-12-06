import type { ContentRequest, PrepareFacts } from '@/shared/messages';
import { factsOf, fingerprint, isVisible, type Registry } from './snapshot';

type Req<T extends ContentRequest['type']> = Extract<ContentRequest, { type: T }>;

export type ActionResult<T = object> =
  | { ok: true; data: T; after?: () => void }
  | { ok: false; error: string };

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

const SENSITIVE_AUTOCOMPLETE = /(cc-|one-time-code|current-password|new-password)/i;
const SENSITIVE_NAME = /(card.?n(um|o)|cvv|cvc|security.?code|\botp\b|one.?time|2fa|verification.?code|iban|routing.?number|\bssn\b)/i;

// FR-AGT-10: password, payment card, and one-time-code fields.
export function isSensitiveField(el: Element): boolean {
  if ((el.getAttribute('type') ?? '').toLowerCase() === 'password') return true;
  if (SENSITIVE_AUTOCOMPLETE.test(el.getAttribute('autocomplete') ?? '')) return true;
  const hints = [el.getAttribute('name'), el.getAttribute('id'), el.getAttribute('placeholder'), el.getAttribute('aria-label')].join(' ');
  return SENSITIVE_NAME.test(hints);
}

type Resolved = { el: Element } | { error: string };

// Re-resolves the id immediately before acting and refuses if the element changed (FR-AGT-04).
export function resolve(reg: Registry, id: string | undefined): Resolved {
  const entry = id ? reg.elements.get(id) : undefined;
  if (!entry) return { error: 'Unknown element id. Read the page again to get current ids.' };
  const el = entry.ref.deref();
  if (!el || !el.isConnected) return { error: 'That element is gone. Read the page again.' };
  if (fingerprint(el) !== entry.fingerprint) return { error: 'That element changed. Read the page again.' };
  return { el };
}

function resolveForm(reg: Registry, id: string | undefined): { form: HTMLFormElement } | { error: string } {
  const form = id ? reg.forms.get(id)?.deref() : undefined;
  if (!form || !form.isConnected) return { error: 'Unknown or removed form. Read the page again.' };
  return { form };
}

const TEXT_TYPES = new Set(['', 'text', 'search', 'email', 'url', 'tel', 'number', 'password', 'date', 'time', 'month', 'week']);

function isTextTarget(el: Element): boolean {
  if (el instanceof HTMLTextAreaElement) return true;
  if (el instanceof HTMLInputElement) return TEXT_TYPES.has(el.type);
  return (el as HTMLElement).isContentEditable === true || el.getAttribute('contenteditable') === 'true';
}

// ---- Highlight (FR-COP-07) ----------------------------------------------------------------

const HL_ID = '__co_surfer_highlight';
let hlTimer: number | undefined;

export function clearHighlight(doc: Document): void {
  clearTimeout(hlTimer);
  doc.getElementById(HL_ID)?.remove();
}

function highlight(doc: Document, el: Element, text: string): void {
  clearHighlight(doc);
  el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' as ScrollBehavior });
  const r = el.getBoundingClientRect();
  const host = doc.createElement('div');
  host.id = HL_ID;
  // Closed shadow root keeps page CSS and scripts away from the overlay.
  const root = host.attachShadow({ mode: 'closed' });
  const box = doc.createElement('div');
  box.style.cssText = `position:fixed;pointer-events:none;z-index:2147483647;box-sizing:border-box;border:3px solid #1a73e8;border-radius:4px;background:rgba(26,115,232,.12);left:${r.left - 3}px;top:${r.top - 3}px;width:${r.width + 6}px;height:${r.height + 6}px`;
  const tag = doc.createElement('div');
  tag.textContent = `Co-Surfer: ${text}`.slice(0, 80);
  tag.style.cssText = 'position:absolute;top:-22px;left:0;background:#1a73e8;color:#fff;font:12px system-ui;padding:2px 6px;border-radius:4px;white-space:nowrap';
  box.append(tag);
  root.append(box);
  doc.documentElement.append(host);
  hlTimer = window.setTimeout(() => clearHighlight(doc), 30_000);
}

// ---- Prepare: resolve, highlight, report facts; changes nothing ---------------------------

const HIDDEN_HELP =
  'That element is hidden or collapsed. Like a person would: open the menu or drawer that contains it (click its button), hover over its parent, expand the section, or scroll to load more, then read the page again.';

export function prepare(doc: Document, reg: Registry, req: Req<'content.prepare'>): ActionResult<PrepareFacts> {
  const pageOrigin = doc.location?.origin ?? '';

  if (req.action === 'submit') {
    const f = resolveForm(reg, req.formId);
    if ('error' in f) return fail(f.error);
    const submit = f.form.querySelector('button[type="submit"], input[type="submit"], button:not([type])');
    highlight(doc, submit ?? f.form, 'submit form');
    return {
      ok: true,
      data: {
        tag: 'form',
        role: 'form',
        label: submit ? factsOf(submit).label : '',
        inForm: true,
        formMethod: (f.form.getAttribute('method') ?? 'get').toLowerCase(),
        formHasPassword: !!f.form.querySelector('input[type="password"]'),
        sensitive: false,
        disabled: false,
        pageOrigin,
      },
    };
  }

  const r = resolve(reg, req.elementId);
  if ('error' in r) return fail(r.error);
  const el = r.el;
  if (!isVisible(el)) return fail(HIDDEN_HELP);
  if (req.action === 'type' && !isTextTarget(el)) return fail('That element is not a text field.');
  if (req.action === 'select' && !(el instanceof HTMLSelectElement)) return fail('That element is not a dropdown.');
  if (req.action === 'attach' && !(el instanceof HTMLInputElement && el.type === 'file')) return fail('That element is not a file input.');

  highlight(doc, el, req.label ?? req.action);
  const facts = factsOf(el, true);
  return {
    ok: true,
    data: {
      ...facts,
      sensitive: isSensitiveField(el),
      disabled: (el as HTMLInputElement).disabled === true,
      ...(el instanceof HTMLInputElement && el.accept ? { accept: el.accept.slice(0, 200) } : {}),
      ...(el instanceof HTMLSelectElement ? { options: Array.from(el.options).slice(0, 100).map((o) => o.label || o.text) } : {}),
      pageOrigin,
    },
  };
}

// ---- Execute: the fixed set of operations -------------------------------------------------

// Sets a value through the native setter so frameworks that track input state (React) notice it.
function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, value);
}

function fireInput(el: Element): void {
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

function mouseInit(el: Element, extra: MouseEventInit = {}): MouseEventInit {
  const r = el.getBoundingClientRect();
  return { bubbles: true, cancelable: true, composed: true, view: el.ownerDocument.defaultView, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0, ...extra };
}

const Pointer = (): typeof MouseEvent => (typeof PointerEvent === 'function' ? (PointerEvent as unknown as typeof MouseEvent) : MouseEvent);

// What a mouse does when it arrives over an element. Scripts cannot trigger pure-CSS :hover styles,
// but menus driven by mouseover/mouseenter handlers do respond.
function hover(el: HTMLElement): void {
  el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' as ScrollBehavior });
  const P = Pointer();
  for (const node of [el, ...ancestors(el, 4)]) {
    node.dispatchEvent(new P('pointerover', mouseInit(el)));
    node.dispatchEvent(new MouseEvent('mouseover', mouseInit(el)));
    node.dispatchEvent(new P('pointerenter', { ...mouseInit(el), bubbles: false }));
    node.dispatchEvent(new MouseEvent('mouseenter', { ...mouseInit(el), bubbles: false }));
  }
  el.dispatchEvent(new P('pointermove', mouseInit(el)));
  el.dispatchEvent(new MouseEvent('mousemove', mouseInit(el)));
}

function ancestors(el: Element, n: number): Element[] {
  const out: Element[] = [];
  for (let p = el.parentElement; p && out.length < n; p = p.parentElement) out.push(p);
  return out;
}

// A click the way a person makes it: bring the target into view, move onto it, press, release, click.
function humanClick(el: HTMLElement): void {
  hover(el);
  const P = Pointer();
  el.dispatchEvent(new P('pointerdown', mouseInit(el)));
  el.dispatchEvent(new MouseEvent('mousedown', mouseInit(el)));
  el.focus?.();
  el.dispatchEvent(new P('pointerup', mouseInit(el)));
  el.dispatchEvent(new MouseEvent('mouseup', mouseInit(el)));
  el.click();
}

function acceptsFile(accept: string, name: string, mime: string): boolean {
  if (!accept.trim()) return true;
  const ext = `.${name.toLowerCase().split('.').pop()}`;
  return accept
    .toLowerCase()
    .split(',')
    .map((t) => t.trim())
    .some((t) => t === ext || t === mime.toLowerCase() || t === '*/*' || (t.endsWith('/*') && mime.toLowerCase().startsWith(t.slice(0, -1))));
}

export function execute(doc: Document, reg: Registry, req: Req<'content.execute'>): ActionResult<Record<string, unknown>> {
  clearHighlight(doc);

  if (req.action === 'submit') {
    const f = resolveForm(reg, req.formId);
    if ('error' in f) return fail(f.error);
    if (!f.form.checkValidity()) {
      const bad = Array.from(f.form.elements)
        .filter((e) => e instanceof HTMLInputElement || e instanceof HTMLSelectElement || e instanceof HTMLTextAreaElement)
        .filter((e) => !(e as HTMLInputElement).checkValidity())
        .slice(0, 5)
        .map((e) => factsOf(e).label || (e as HTMLInputElement).name || 'a field');
      return fail(`The form has missing or invalid fields: ${bad.join(', ')}.`);
    }
    return { ok: true, data: { submitted: true }, after: () => f.form.requestSubmit() };
  }

  const r = resolve(reg, req.elementId);
  if ('error' in r) return fail(r.error);
  const el = r.el;
  if (!isVisible(el)) return fail(HIDDEN_HELP);
  if ((el as HTMLInputElement).disabled) return fail('That element is disabled.');

  switch (req.action) {
    case 'click': {
      const target = el as HTMLElement;
      // The click runs after the reply is sent, because it may navigate and tear this page down.
      return { ok: true, data: { clicked: factsOf(el).label }, after: () => humanClick(target) };
    }
    case 'hover': {
      hover(el as HTMLElement);
      return { ok: true, data: { hovered: factsOf(el).label } };
    }
    case 'type': {
      if (!isTextTarget(el)) return fail('That element is not a text field.');
      const text = req.text ?? '';
      el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' as ScrollBehavior });
      (el as HTMLElement).focus?.();
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
        setNativeValue(el, text);
        fireInput(el);
        if (el.value !== text) return fail('The page did not accept the typed text.');
      } else {
        el.textContent = text;
        fireInput(el);
      }
      return { ok: true, data: { typedChars: text.length, label: factsOf(el).label } };
    }
    case 'select': {
      if (!(el instanceof HTMLSelectElement)) return fail('That element is not a dropdown.');
      const want = (req.option ?? '').trim().toLowerCase();
      const opts = Array.from(el.options);
      const hit =
        opts.find((o) => (o.label || o.text).trim().toLowerCase() === want || o.value.toLowerCase() === want) ??
        opts.find((o) => (o.label || o.text).toLowerCase().includes(want));
      if (!hit || !want) return fail(`No such option. Available: ${opts.slice(0, 10).map((o) => o.label || o.text).join(', ')}.`);
      el.value = hit.value;
      fireInput(el);
      return { ok: true, data: { selected: hit.label || hit.text, label: factsOf(el).label } };
    }
    case 'attach': {
      if (!(el instanceof HTMLInputElement && el.type === 'file')) return fail('That element is not a file input.');
      if (!req.file) return fail('No file was provided.');
      if (!acceptsFile(el.accept, req.file.name, req.file.mime)) return fail('That file input does not accept this file type.');
      const dt = new DataTransfer();
      dt.items.add(new File([req.file.content], req.file.name, { type: req.file.mime }));
      el.files = dt.files;
      fireInput(el);
      return { ok: true, data: { attached: req.file.name, label: factsOf(el).label } };
    }
  }
}

// ---- Scroll and wait ----------------------------------------------------------------------

export function scroll(doc: Document, reg: Registry, req: Req<'content.scroll'>): ActionResult<{ y: number; max: number }> {
  const win = doc.defaultView!;
  if (req.elementId) {
    const r = resolve(reg, req.elementId);
    if ('error' in r) return fail(r.error);
    r.el.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior });
  } else {
    const page = win.innerHeight * 0.8;
    const top = { up: -page, down: page, top: -win.scrollY, bottom: doc.documentElement.scrollHeight }[req.direction ?? 'down'];
    win.scrollBy({ top, behavior: 'instant' as ScrollBehavior });
  }
  return { ok: true, data: { y: Math.round(win.scrollY), max: Math.max(0, doc.documentElement.scrollHeight - win.innerHeight) } };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function waitFor(doc: Document, req: Req<'content.wait'>): Promise<ActionResult<{ found: boolean }>> {
  const limit = Math.min(req.ms ?? 5000, 10_000);
  if (!req.text) {
    await sleep(limit);
    return { ok: true, data: { found: true } };
  }
  const needle = req.text.toLowerCase();
  const deadline = Date.now() + limit;
  while (Date.now() < deadline) {
    const body = doc.body as HTMLElement;
    if ((body.innerText ?? body.textContent ?? '').toLowerCase().includes(needle)) return { ok: true, data: { found: true } };
    await sleep(200);
  }
  return { ok: true, data: { found: false } };
}
