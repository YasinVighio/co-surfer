import type { SearchResult, SourceMatch } from '@/shared/snapshot';
import { INTERACTIVE, clean, inViewport, isVisible, labelOf, roleOf, fingerprint, type Registry } from './snapshot';

// "Search the page source": plain DOM APIs only (no libraries, no page script execution). It looks
// where the visible snapshot does not: hidden nodes, attribute values, inline scripts and JSON,
// open shadow roots, and same-origin iframes.

const MAX_NODES = 25_000;
const SCRIPT_SCAN = 300_000;
const SHOWN_ATTRS = ['id', 'class', 'name', 'type', 'aria-label', 'title', 'placeholder', 'href', 'value', 'onclick', 'data-action', 'data-testid', 'for'];

// Every document the content script can read: the page, open shadow roots, same-origin iframes.
export function documentsAndRoots(doc: Document): ParentNode[] {
  const roots: ParentNode[] = [doc];
  for (let i = 0; i < roots.length && roots.length < 200; i++) {
    for (const el of Array.from(roots[i]!.querySelectorAll('*')).slice(0, MAX_NODES)) {
      if (el.shadowRoot) roots.push(el.shadowRoot);
      if (el instanceof HTMLIFrameElement) {
        try {
          if (el.contentDocument) roots.push(el.contentDocument);
        } catch {
          // Cross-origin frame: not readable.
        }
      }
    }
  }
  return roots;
}

function ownText(el: Element): string {
  let t = '';
  for (const n of Array.from(el.childNodes)) if (n.nodeType === 3) t += n.textContent ?? '';
  return clean(t, 300);
}

function openingTag(el: Element): string {
  const attrs = SHOWN_ATTRS.flatMap((a) => (el.hasAttribute(a) ? [`${a}="${clean(el.getAttribute(a), 60)}"`] : []));
  return `<${el.tagName.toLowerCase()}${attrs.length ? ` ${attrs.join(' ')}` : ''}>`;
}

function pathOf(el: Element): string {
  const parts: string[] = [];
  for (let n: Element | null = el; n && parts.length < 5 && n.tagName !== 'HTML'; n = n.parentElement) {
    const cls = typeof (n as HTMLElement).className === 'string' ? (n as HTMLElement).className.trim().split(/\s+/)[0] : '';
    parts.unshift(`${n.tagName.toLowerCase()}${n.id ? `#${n.id}` : cls ? `.${cls}` : ''}`);
  }
  return parts.join(' > ').slice(0, 300);
}

const isClickable = (el: Element) => el.matches(INTERACTIVE) || el.hasAttribute('onclick') || getComputedStyle(el).cursor === 'pointer';

// The control a match belongs to: the node itself, an interactive ancestor, or one inside it.
function targetOf(el: Element): Element | null {
  if (isClickable(el)) return el;
  return el.closest(INTERACTIVE) ?? el.querySelector(INTERACTIVE);
}

export function register(reg: Registry, el: Element): string {
  for (const [id, e] of reg.elements) if (id.startsWith('s') && e.ref.deref() === el) return id;
  let n = 1;
  while (reg.elements.has(`s${n}`)) n++;
  const id = `s${n}`;
  reg.elements.set(id, { ref: new WeakRef(el), fingerprint: fingerprint(el) });
  return id;
}

function describe(reg: Registry, target: Element | null): Pick<SourceMatch, 'id' | 'role' | 'label'> {
  if (!target) return {};
  return { id: register(reg, target), role: roleOf(target).slice(0, 40), label: labelOf(target) };
}

export function searchSource(doc: Document, reg: Registry, query: string, max = 12): SearchResult {
  for (const id of Array.from(reg.elements.keys())) if (id.startsWith('s')) reg.elements.delete(id);
  const words = query.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
  const wanted = words.length ? words : [query.toLowerCase()];
  const need = Math.ceil(wanted.length / 2);

  const found: { el: Element; score: number; snippet: string; viaScript: boolean }[] = [];
  for (const root of documentsAndRoots(doc)) {
    for (const el of Array.from(root.querySelectorAll('*')).slice(0, MAX_NODES)) {
      const tag = el.tagName;
      if (tag === 'STYLE' || tag === 'HTML' || tag === 'BODY' || tag === 'HEAD') continue;
      if (tag === 'SCRIPT') {
        const code = (el.textContent ?? '').slice(0, SCRIPT_SCAN).toLowerCase();
        const at = wanted.map((w) => code.indexOf(w)).filter((i) => i >= 0);
        if (at.length >= need) {
          const i = Math.min(...at);
          found.push({ el, score: at.length, snippet: `script: …${clean((el.textContent ?? '').slice(Math.max(0, i - 80), i + 140), 220)}…`, viaScript: true });
        }
        continue;
      }
      const attrs = SHOWN_ATTRS.map((a) => el.getAttribute(a) ?? '').join(' ');
      const own = `${tag} ${attrs} ${ownText(el)}`.toLowerCase();
      const parentText = clean(el.parentElement?.textContent, 300).toLowerCase();
      let score = 0;
      let ownHits = 0;
      for (const w of wanted) {
        if (own.includes(w)) {
          score += 2;
          ownHits++;
        } else if (parentText.includes(w)) score += 1;
      }
      if (ownHits === 0 || score < need * 2) continue;
      const text = ownText(el);
      found.push({ el, score, snippet: `${openingTag(el)}${text ? ` ${text.slice(0, 80)}` : ''}`.slice(0, 300), viaScript: false });
    }
  }

  found.sort((a, b) => b.score - a.score);
  const seen = new Set<Element>();
  const matches: SourceMatch[] = [];
  for (const f of found) {
    const target = f.viaScript ? null : targetOf(f.el);
    const key = target ?? f.el;
    if (seen.has(key)) continue;
    seen.add(key);
    if (matches.length < max) {
      matches.push({ ...describe(reg, target), visible: isVisible(f.el), path: pathOf(f.el), snippet: f.snippet });
    }
  }
  // Matches that carry a control the agent can act on come first.
  matches.sort((a, b) => Number(!a.id) - Number(!b.id));
  return { matches, total: seen.size };
}

// ---- Inspect (what DevTools' Elements panel would tell a person) ---------------------------

function hiddenReason(el: Element): string | null {
  for (let n: Element | null = el; n; n = n.parentElement) {
    const cs = getComputedStyle(n);
    const what = n === el ? 'itself' : `ancestor ${openingTag(n).slice(0, 120)}`;
    if (n.hasAttribute('hidden')) return `${what} has the hidden attribute`;
    if (cs.display === 'none') return `${what} has display:none`;
    if (cs.visibility === 'hidden') return `${what} has visibility:hidden`;
    if (cs.opacity === '0') return `${what} has opacity:0`;
  }
  return null;
}

// Controls that open or toggle the given element, found through the standard attributes.
function controllersOf(reg: Registry, el: Element): string[] {
  const out: string[] = [];
  for (let n: Element | null = el; n && out.length < 4; n = n.parentElement) {
    if (!n.id) continue;
    const id = CSS.escape(n.id);
    const sel = `[aria-controls~="${id}"], [data-target="#${id}"], [data-bs-target="#${id}"], [data-bs-toggle][href="#${id}"], a[href="#${id}"], label[for="${id}"]`;
    for (const c of Array.from(el.ownerDocument.querySelectorAll(sel)).slice(0, 4)) {
      if (c === el) continue;
      out.push(`${register(reg, c)} ${roleOf(c)} "${labelOf(c)}" opens #${n.id}`);
    }
  }
  return out.slice(0, 4);
}

export function inspectElement(doc: Document, reg: Registry, el: Element): string {
  const cs = getComputedStyle(el);
  const r = el.getBoundingClientRect();
  const lines = [
    `Element: ${openingTag(el)} role=${roleOf(el)} label="${labelOf(el)}"`,
    `Path: ${pathOf(el)}`,
    `Markup: ${clean(el.outerHTML, 500)}`,
    `Visible: ${isVisible(el)}${isVisible(el) ? `, in viewport: ${inViewport(el)}` : ''}`,
    `Box: ${Math.round(r.width)}x${Math.round(r.height)} at (${Math.round(r.left)},${Math.round(r.top)})`,
    `Style: display=${cs.display} visibility=${cs.visibility} opacity=${cs.opacity} position=${cs.position} pointer-events=${cs.pointerEvents} cursor=${cs.cursor} z-index=${cs.zIndex}`,
  ];
  const hidden = hiddenReason(el);
  if (hidden) lines.push(`Hidden because: ${hidden}`);
  if ((el as HTMLInputElement).disabled) lines.push('Disabled: true');
  if (r.width > 0 && r.height > 0) {
    const top = doc.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (top && top !== el && !el.contains(top) && !top.contains(el)) lines.push(`Covered by: ${openingTag(top)} (something is on top; close it first)`);
  }
  const openers = controllersOf(reg, el);
  if (openers.length) lines.push(`Opened by (click one of these first):\n${openers.map((o) => `[${o}]`).join('\n')}`);
  return lines.join('\n');
}
