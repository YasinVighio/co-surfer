export type CitationSegment =
  | { type: 'text'; text: string }
  | { type: 'tab'; tabId: number; raw: string }
  | { type: 'file'; label: string; raw: string };

// The model cites sources as [tab 12] or [file notes.md:L10-20] (FR-TAB-11, FR-COP citations).
const CITATION = /\[(tab (\d+)|file ([^\]\n]{1,200}))\]/g;

export function parseCitations(text: string): CitationSegment[] {
  const out: CitationSegment[] = [];
  let last = 0;
  for (const m of text.matchAll(CITATION)) {
    const at = m.index ?? 0;
    if (at > last) out.push({ type: 'text', text: text.slice(last, at) });
    if (m[2]) out.push({ type: 'tab', tabId: Number(m[2]), raw: m[0] });
    else out.push({ type: 'file', label: m[3] ?? '', raw: m[0] });
    last = at + m[0].length;
  }
  if (last < text.length) out.push({ type: 'text', text: text.slice(last) });
  return out;
}
