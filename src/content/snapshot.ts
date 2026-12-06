import { classifyElement, type ElementFacts } from '@/shared/risk';
import type { Extraction, Snapshot, SnapshotElement } from '@/shared/snapshot';

export interface SnapshotOptions {
  maxTextChars: number;
  maxElements: number;
}

// Ids handed to the model resolve through this registry at action time. Each entry carries a
// fingerprint so a changed or replaced element fails safely instead of being clicked (FR-AGT-04).
export interface Registry {
  elements: Map<string, { ref: WeakRef<Element>; fingerprint: string }>;
  forms: Map<string, WeakRef<HTMLFormElement>>;
}

export const createRegistry = (): Registry => ({ elements: new Map(), forms: new Map() });

export const INTERACTIVE =
  'a[href], button, input, select, textarea, summary, [role="button"], [role="link"], [role="checkbox"], [role="radio"], [role="tab"], [role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [role="option"], [role="combobox"], [role="searchbox"], [role="switch"], [contenteditable="true"]';

function isHiddenByStyle(el: Element): boolean {
  if (el.hasAttribute('hidden')) return true;
  const style = el.ownerDocument.defaultView?.getComputedStyle(el);
  return style?.display === 'none' || style?.visibility === 'hidden';
}

export function isVisible(el: Element): boolean {
  if (typeof el.checkVisibility === 'function') {
    return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  }
  for (let n: Element | null = el; n; n = n.parentElement) if (isHiddenByStyle(n)) return false;
  return true;
}

export function clean(text: string | null | undefined, max: number): string {
  return (text ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

// Visible text only. Hidden (display:none) text is skipped; it is still untrusted either way.
function visibleText(root: Element, max: number): { text: string; truncated: boolean } {
  const doc = root.ownerDocument;
  const walker = doc.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
  const parts: string[] = [];
  let size = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!parent || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(parent.tagName)) continue;
    const t = clean(node.textContent, max);
    if (!t || !isVisible(parent)) continue;
    parts.push(t);
    size += t.length + 1;
    if (size >= max) return { text: parts.join(' ').slice(0, max), truncated: true };
  }
  return { text: parts.join(' '), truncated: false };
}

// Many sites build icons and cards from plain divs and spans that react to clicks. They are found
// by their pointer cursor and treated as clickable, like a person would.
const clickables = new WeakSet<Element>();

export function roleOf(el: Element): string {
  const explicit = el.getAttribute('role');
  if (explicit) return explicit;
  const tag = el.tagName.toLowerCase();
  if (tag === 'a') return 'link';
  if (tag === 'select') return 'combobox';
  if (tag === 'textarea') return 'textbox';
  if (tag === 'input') {
    const type = (el.getAttribute('type') ?? 'text').toLowerCase();
    if (type === 'checkbox' || type === 'radio') return type;
    if (type === 'file') return 'file_input';
    if (type === 'submit' || type === 'button' || type === 'reset') return 'button';
    return 'textbox';
  }
  if (clickables.has(el)) return 'clickable';
  return tag;
}

export function labelOf(el: Element): string {
  const doc = el.ownerDocument;
  const aria = el.getAttribute('aria-label');
  if (aria) return clean(aria, 200);
  const by = el.getAttribute('aria-labelledby');
  if (by) {
    const t = by.split(/\s+/).map((id) => doc.getElementById(id)?.textContent ?? '').join(' ');
    if (clean(t, 200)) return clean(t, 200);
  }
  const id = el.getAttribute('id');
  if (id) {
    const lbl = doc.querySelector(`label[for="${CSS.escape(id)}"]`);
    if (lbl && clean(lbl.textContent, 200)) return clean(lbl.textContent, 200);
  }
  const wrapping = el.closest('label');
  if (wrapping && clean(wrapping.textContent, 200)) return clean(wrapping.textContent, 200);
  const tag = el.tagName.toLowerCase();
  const type = (el.getAttribute('type') ?? '').toLowerCase();
  // Button-like inputs expose their caption; other inputs never expose their value (may be secret).
  if (tag === 'input' && ['submit', 'button', 'reset'].includes(type)) return clean(el.getAttribute('value'), 200);
  const text = tag === 'input' || tag === 'textarea' || tag === 'select' ? '' : clean(el.textContent, 200);
  if (text) return text;
  // Icon-only controls: image alt, SVG title, then title, placeholder, and name attributes.
  const alt = tag === 'img' ? el.getAttribute('alt') : el.querySelector('img[alt]')?.getAttribute('alt');
  const svgTitle = el.querySelector('svg title')?.textContent;
  return clean(alt || svgTitle || el.getAttribute('title') || el.getAttribute('placeholder') || el.getAttribute('name'), 200);
}

const HINT_WORDS = /(cart|basket|bag|checkout|menu|hamburger|search|close|dismiss|remove|delete|trash|add|buy|wishlist|favou?rite|account|profile|login|sign-?in|filter|quantity|increase|decrease|plus|minus|next|prev|previous|expand|collapse|toggle)/gi;

// A short clue for controls whose visible label says little: words from the id, classes, test ids,
// and link path, such as "cart" or "menu".
function hintOf(el: Element, label: string): string {
  const raw = [
    el.getAttribute('id'),
    typeof (el as HTMLElement).className === 'string' ? (el as HTMLElement).className : '',
    el.getAttribute('data-testid'),
    el.getAttribute('data-test'),
    el.getAttribute('aria-controls'),
    el.getAttribute('name'),
    el.getAttribute('href'),
  ]
    .filter(Boolean)
    .join(' ');
  const words = [...new Set((raw.match(HINT_WORDS) ?? []).map((w) => w.toLowerCase()))];
  const lower = label.toLowerCase();
  const fresh = words.filter((w) => !lower.includes(w));
  return fresh.slice(0, 4).join(' ');
}

const REGIONS: [string, string][] = [
  ['dialog, [role="dialog"], [role="alertdialog"], [aria-modal="true"]', 'dialog'],
  ['header, [role="banner"]', 'header'],
  ['nav, [role="navigation"]', 'nav'],
  ['footer, [role="contentinfo"]', 'footer'],
  ['aside, [role="complementary"]', 'sidebar'],
  ['main, [role="main"]', 'main'],
];

function regionOf(el: Element): string | undefined {
  for (const [selector, name] of REGIONS) if (el.closest(selector)) return name;
  return undefined;
}

// The item or card a control belongs to: grow outward from the control while the surrounding block
// is still a single small item (few controls, short text). That is how "Remove" gets tied to the
// product beside it instead of to a different product elsewhere on the page.
function contextOf(el: Element, ownLabel: string): string {
  let best = '';
  let node = el.parentElement;
  for (let depth = 0; node && depth < 8; depth++, node = node.parentElement) {
    if (/^(BODY|HTML|MAIN|NAV|HEADER|FOOTER|ASIDE)$/.test(node.tagName)) break;
    if (node.querySelectorAll(INTERACTIVE).length > 7) break;
    const text = clean(node.textContent, 500);
    if (text.length > 400) break;
    if (text.length > ownLabel.length + 3) best = text;
  }
  return clean(best.replace(ownLabel, ' '), 140);
}

export function inViewport(el: Element): boolean {
  const win = el.ownerDocument.defaultView;
  const r = el.getBoundingClientRect();
  if (!win || (r.width === 0 && r.height === 0)) return true;
  return r.bottom > 0 && r.top < win.innerHeight && r.right > 0 && r.left < win.innerWidth;
}

function findClickables(doc: Document): Element[] {
  const win = doc.defaultView;
  if (!win) return [];
  const pointer = new Map<Element, boolean>();
  const isPointer = (e: Element): boolean => {
    let v = pointer.get(e);
    if (v === undefined) {
      v = win.getComputedStyle(e).cursor === 'pointer';
      pointer.set(e, v);
    }
    return v;
  };
  const found: Element[] = [];
  for (const el of Array.from(doc.querySelectorAll('div, span, li, img, svg, i, td, p')).slice(0, 4000)) {
    if (found.length >= 60) break;
    if (!isPointer(el)) continue;
    // Only the outermost pointer element of a group, and never something already interactive.
    if (el.parentElement && isPointer(el.parentElement)) continue;
    if (el.closest(INTERACTIVE) || !isVisible(el)) continue;
    const label = labelOf(el);
    if (!label && !hintOf(el, '')) continue;
    if (label.length > 80) continue;
    clickables.add(el);
    found.push(el);
  }
  return found;
}

function stateOf(el: Element): string[] {
  const s: string[] = [];
  const input = el as HTMLInputElement;
  if (input.disabled) s.push('disabled');
  if (input.checked) s.push('checked');
  if (input.required) s.push('required');
  if (input.readOnly) s.push('readonly');
  if (el.getAttribute('aria-expanded') === 'true') s.push('expanded');
  if (el.getAttribute('aria-expanded') === 'false') s.push('collapsed');
  const type = (el.getAttribute('type') ?? '').toLowerCase();
  // Only whether a field is filled, never what it contains.
  if (['INPUT', 'TEXTAREA'].includes(el.tagName) && !['checkbox', 'radio', 'submit', 'button'].includes(type) && input.value) {
    s.push('filled');
  }
  return s;
}

export const fingerprint = (el: Element) => `${el.tagName}|${roleOf(el)}|${labelOf(el)}`;

export function factsOf(el: Element, withContext = false): ElementFacts & { context?: string } {
  const form = el.closest('form');
  const type = (el.getAttribute('type') ?? '').toLowerCase();
  const label = labelOf(el);
  const context = withContext && !INPUT_ROLES.includes(roleOf(el)) ? contextOf(el, label) : '';
  return {
    tag: el.tagName.toLowerCase(),
    role: roleOf(el),
    ...(type ? { type } : {}),
    label,
    ...(context ? { context } : {}),
    ...(el.getAttribute('href') ? { href: (el as HTMLAnchorElement).href || el.getAttribute('href')! } : {}),
    inForm: !!form,
    ...(form ? { formMethod: (form.getAttribute('method') ?? 'get').toLowerCase(), formHasPassword: !!form.querySelector('input[type="password"]') } : {}),
    toggles: el.hasAttribute('aria-expanded') || el.hasAttribute('aria-haspopup'),
  };
}

const INPUT_ROLES = ['textbox', 'combobox', 'file_input', 'searchbox'];

function riskOf(el: Element, role: string): SnapshotElement['riskHint'] {
  const risk = INPUT_ROLES.includes(role) ? 'write' : classifyElement('click', factsOf(el));
  return risk === 'read' ? 'none' : risk;
}

// Document order, so elements that sit next to each other on the page stay next to each other.
const byDocumentOrder = (a: Element, b: Element) => (a.compareDocumentPosition(b) & 4 /* FOLLOWING */ ? -1 : 1);

export function buildSnapshot(doc: Document, opts: SnapshotOptions, registry?: Registry): Snapshot {
  registry?.elements.clear();
  registry?.forms.clear();

  const dialogs = Array.from(doc.querySelectorAll('dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]')).filter((d) => isVisible(d));
  const main = doc.querySelector('main, [role="main"]');
  let root: Element = main ?? doc.body;
  let text = visibleText(root, opts.maxTextChars);
  // A page whose <main> is nearly empty keeps its content elsewhere; read the whole body then.
  if (main && text.text.length < 300) {
    root = doc.body;
    text = visibleText(root, opts.maxTextChars);
  }
  // Anything open on top of the page (a cart drawer, a menu, a consent box) is read first.
  const dialogText = dialogs
    .map((d) => visibleText(d, 1500).text)
    .filter(Boolean)
    .join(' | ');
  const textSummary = dialogText ? `[Open dialog] ${dialogText}\n${text.text}`.slice(0, opts.maxTextChars) : text.text;

  const headings = Array.from(doc.querySelectorAll('h1, h2, h3'))
    .filter((h) => isVisible(h))
    .map((h) => clean(h.textContent, 200))
    .filter(Boolean)
    .slice(0, 40);

  const candidates = [...Array.from(doc.querySelectorAll(INTERACTIVE)).filter((e) => (e.getAttribute('type') ?? '').toLowerCase() !== 'hidden'), ...findClickables(doc)].sort(byDocumentOrder);
  const withVis = candidates.map((el) => ({ el, vis: isVisible(el) }));
  const visible = withVis.filter((c) => c.vis);
  const hidden = withVis.filter((c) => !c.vis);
  // What a person can see comes first; a limited number of hidden controls (collapsed menus,
  // closed drawers) are kept too so the agent knows what it could open.
  const hiddenCap = Math.min(hidden.length, 40, Math.floor(opts.maxElements * 0.2));
  const picked = new Set<Element>([...visible.slice(0, opts.maxElements - hiddenCap), ...hidden.slice(0, hiddenCap)].map((c) => c.el));
  const truncated = text.truncated || visible.length + hiddenCap > opts.maxElements || hidden.length > hiddenCap;

  const ids = new Map<Element, string>();
  const elements: SnapshotElement[] = [];
  for (const { el, vis } of withVis) {
    if (!picked.has(el)) continue;
    const type = (el.getAttribute('type') ?? '').toLowerCase();
    const role = roleOf(el);
    const label = labelOf(el);
    const id = `e${elements.length + 1}`;
    ids.set(el, id);
    registry?.elements.set(id, { ref: new WeakRef(el), fingerprint: fingerprint(el) });
    const context = INPUT_ROLES.includes(role) ? '' : contextOf(el, label);
    const hint = hintOf(el, label);
    const region = regionOf(el);
    elements.push({
      id,
      role: role.slice(0, 40),
      label,
      ...(type ? { type: type.slice(0, 40) } : {}),
      state: stateOf(el).slice(0, 8),
      visible: vis,
      riskHint: riskOf(el, role),
      ...(context ? { context } : {}),
      ...(region ? { region } : {}),
      ...(hint ? { hint: hint.slice(0, 80) } : {}),
      ...(vis ? { inView: inViewport(el) } : {}),
    });
  }

  const forms = Array.from(doc.querySelectorAll('form'))
    .filter((f) => isVisible(f))
    .slice(0, 20)
    .map((f, i) => {
      const fields = Array.from(f.querySelectorAll('input, select, textarea'))
        .filter((x) => ids.has(x))
        .slice(0, 60)
        .map((x) => ({
          elementId: ids.get(x)!,
          label: labelOf(x),
          type: (x.getAttribute('type') ?? x.tagName.toLowerCase()).toLowerCase().slice(0, 40),
        }));
      const submit = f.querySelector('button[type="submit"], input[type="submit"], button:not([type])');
      const submitId = submit ? ids.get(submit) : undefined;
      registry?.forms.set(`f${i + 1}`, new WeakRef(f));
      return { id: `f${i + 1}`, fields, ...(submitId ? { submitElementId: submitId } : {}) };
    });

  return {
    url: doc.location?.href.slice(0, 2000) ?? '',
    title: clean(doc.title, 300),
    timestamp: Date.now(),
    headings,
    textSummary,
    elements,
    forms,
    truncated,
  };
}

export function extractStructured(doc: Document): Extraction {
  const tables = Array.from(doc.querySelectorAll('table'))
    .filter((t) => isVisible(t))
    .slice(0, 10)
    .map((t) => {
      const rows = Array.from(t.querySelectorAll('tr')).map((tr) =>
        Array.from(tr.querySelectorAll('th, td')).slice(0, 20).map((c) => clean(c.textContent, 200)),
      );
      const headRow = t.querySelector('thead tr, tr:has(th)');
      const headers = headRow ? Array.from(headRow.querySelectorAll('th, td')).slice(0, 20).map((c) => clean(c.textContent, 100)) : [];
      const body = headers.length ? rows.filter((r) => r.join('|') !== headers.join('|')) : rows;
      const caption = clean(t.querySelector('caption')?.textContent, 200);
      return { ...(caption ? { caption } : {}), headers, rows: body.slice(0, 100) };
    });
  const lists = Array.from(doc.querySelectorAll('ul, ol'))
    .filter((l) => isVisible(l))
    .map((l) => Array.from(l.children).filter((c) => c.tagName === 'LI').map((li) => clean(li.textContent, 300)))
    .filter((items) => items.length >= 3)
    .slice(0, 10)
    .map((items) => ({ items: items.slice(0, 60) }));
  return { tables, lists };
}

export function getSelectionText(doc: Document, max = 5000): string {
  return (doc.getSelection()?.toString() ?? '').slice(0, max);
}
