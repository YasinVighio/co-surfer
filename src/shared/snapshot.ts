import { z } from 'zod';

// Snapshots come from the page's content script, so every field is length-bounded on receipt.
const Str = (max: number) => z.string().max(max);

export const ElementSchema = z.object({
  id: Str(20),
  role: Str(40),
  label: Str(200),
  type: Str(40).optional(),
  state: z.array(Str(20)).max(8),
  visible: z.boolean(),
  riskHint: z.enum(['none', 'write', 'irreversible']),
  // What a person would see around the control: the item or card it belongs to, the page region
  // it sits in, whether it is on screen, and a hint for icon-only controls.
  context: Str(160).optional(),
  region: Str(20).optional(),
  inView: z.boolean().optional(),
  hint: Str(80).optional(),
});
export type SnapshotElement = z.infer<typeof ElementSchema>;

export const FormSchema = z.object({
  id: Str(20),
  fields: z.array(z.object({ elementId: Str(20), label: Str(200), type: Str(40) })).max(60),
  submitElementId: Str(20).optional(),
});

export const SnapshotSchema = z.object({
  url: Str(2000),
  title: Str(300),
  timestamp: z.number(),
  headings: z.array(Str(200)).max(40),
  textSummary: Str(50_000),
  elements: z.array(ElementSchema).max(300),
  forms: z.array(FormSchema).max(20),
  truncated: z.boolean(),
});
export type Snapshot = z.infer<typeof SnapshotSchema>;

export const ExtractionSchema = z.object({
  tables: z
    .array(z.object({ caption: Str(200).optional(), headers: z.array(Str(100)).max(20), rows: z.array(z.array(Str(200)).max(20)).max(100) }))
    .max(10),
  lists: z.array(z.object({ items: z.array(Str(300)).max(60) })).max(10),
});
export type Extraction = z.infer<typeof ExtractionSchema>;

export function elementLine(e: SnapshotElement): string {
  const flags = [
    ...e.state,
    ...(e.visible ? (e.inView === false ? ['below-fold'] : []) : ['hidden']),
    ...(e.riskHint === 'none' ? [] : [`risk:${e.riskHint}`]),
  ];
  const type = e.type ? `(${e.type})` : '';
  const hint = e.hint ? ` (hint: ${e.hint})` : '';
  const where = e.region && e.region !== 'main' ? ` in ${e.region}` : '';
  const near = e.context ? ` near "${e.context}"` : '';
  return `[${e.id}] ${e.role}${type} "${e.label}"${hint}${where}${near}${flags.length ? ` {${flags.join(',')}}` : ''}`;
}

// Keeps whole lines until the budget is used.
function capLines(lines: string[], max: number): { text: string; cut: number } {
  const out: string[] = [];
  let used = 0;
  for (const l of lines) {
    if (used + l.length + 1 > max) break;
    out.push(l);
    used += l.length + 1;
  }
  return { text: out.join('\n'), cut: lines.length - out.length };
}

// Compact text form for the model, hard-capped so one tab cannot blow the budget (FR-TAB-08).
// The element list comes before the long page text and has its own share of the budget, so a
// busy page can never push the controls (a cart icon, a remove button) out of view.
export function snapshotToText(s: Snapshot, maxChars: number): string {
  const head = [`URL: ${s.url}`, `Title: ${s.title}`, s.headings.length ? `Headings:\n${s.headings.map((h) => `- ${h}`).join('\n')}` : '']
    .filter(Boolean)
    .join('\n');

  const els = capLines(s.elements.map(elementLine), Math.floor(maxChars * 0.55));
  const elementsBlock = s.elements.length
    ? `Interactive elements (ids stay valid until the page changes; "near" is the item or card a control belongs to):\n${els.text}${els.cut ? `\n(${els.cut} more elements not shown; use find_elements to search)` : ''}`
    : '';

  const forms = s.forms.length
    ? `Forms:\n${s.forms.map((f) => `${f.id}: fields ${f.fields.map((x) => x.elementId).join(',')}${f.submitElementId ? `; submit ${f.submitElementId}` : ''}`).join('\n')}`
    : '';

  const used = head.length + elementsBlock.length + forms.length + 12;
  const room = Math.max(500, maxChars - used);
  const text = s.textSummary.length > room ? `${s.textSummary.slice(0, room)}\n(text truncated)` : s.textSummary;

  return [head, elementsBlock, forms, `Text:\n${text}`, s.truncated ? '(page content was truncated)' : ''].filter(Boolean).join('\n\n');
}

export function extractionToText(x: Extraction): string {
  const tables = x.tables.map(
    (t, i) => `Table ${i + 1}${t.caption ? ` (${t.caption})` : ''}\n${[t.headers, ...t.rows].map((r) => r.join(' | ')).join('\n')}`,
  );
  const lists = x.lists.map((l, i) => `List ${i + 1}\n${l.items.map((it) => `- ${it}`).join('\n')}`);
  return [...tables, ...lists].join('\n\n') || 'No tables or lists found.';
}

// Result of searching the page source for controls the visible snapshot missed.
export const SourceMatchSchema = z.object({
  // Set when the match is, or sits inside or next to, a control the agent can act on.
  id: z.string().max(20).optional(),
  role: z.string().max(40).optional(),
  label: z.string().max(200).optional(),
  visible: z.boolean(),
  path: z.string().max(300),
  snippet: z.string().max(300),
});
export type SourceMatch = z.infer<typeof SourceMatchSchema>;

export const SearchResultSchema = z.object({ matches: z.array(SourceMatchSchema).max(30), total: z.number().int() });
export type SearchResult = z.infer<typeof SearchResultSchema>;

export function sourceMatchLine(m: SourceMatch): string {
  const who = m.id ? `[${m.id}] ${m.role ?? 'element'} "${m.label ?? ''}"${m.visible ? '' : ' {hidden}'} ` : `(no control) ${m.visible ? '' : '{hidden} '}`;
  return `${who}at ${m.path}\n    ${m.snippet}`;
}
