// 'user' marks the user's own answers from the panel; they are the one trusted kind and are not wrapped.
export type DataKind = 'tab' | 'file' | 'tool' | 'selection' | 'user';

function nonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function cleanLabel(label: string): string {
  return label.replace(/[\r\n"<>[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
}

// Page text, tab content, file content, and tool output are untrusted (SECURITY: Treat external
// content as data). A per-block random id means the content cannot forge the closing marker, and
// any literal marker text inside the content is defanged.
export function wrapUntrusted(kind: DataKind, source: string, text: string): string {
  const id = nonce();
  const body = text.replace(/UNTRUSTED_DATA/gi, 'UNTRUSTED-DATA');
  return `[[UNTRUSTED_DATA id=${id} kind=${kind} source="${cleanLabel(source)}"]]\n${body}\n[[/UNTRUSTED_DATA id=${id}]]`;
}

export function truncate(text: string, max: number): { text: string; truncated: boolean } {
  if (text.length <= max) return { text, truncated: false };
  return { text: text.slice(0, max), truncated: true };
}
