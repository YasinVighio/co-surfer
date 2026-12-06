import { z } from 'zod';

// FR-FIL-02 (v1 scope reduced by the user to text and Markdown), FR-FIL-03.
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
export const MAX_FILES = 10;
export const CHUNK_CHARS = 3000;
export const MAX_CHUNKS_PER_FILE = 2000;

export const ATTACHMENT_KINDS = ['txt', 'md'] as const;
export type AttachmentKind = (typeof ATTACHMENT_KINDS)[number];

export const ChunkSchema = z.object({
  index: z.number().int().min(0),
  text: z.string().max(CHUNK_CHARS * 2),
  startLine: z.number().int().min(1),
  endLine: z.number().int().min(1),
});
export type Chunk = z.infer<typeof ChunkSchema>;

export const AttachmentMetaSchema = z.object({
  id: z.string().max(64),
  name: z.string().max(200),
  kind: z.enum(ATTACHMENT_KINDS),
  size: z.number().int().min(0),
  charCount: z.number().int().min(0),
  lineCount: z.number().int().min(0),
  chunkCount: z.number().int().min(0),
  preview: z.string().max(400),
  status: z.literal('ready'),
  createdAt: z.number(),
});
export type AttachmentMeta = z.infer<typeof AttachmentMetaSchema>;

// What the parser worker hands back; the service worker re-validates it before storing.
export const ParsedAttachmentSchema = z.object({
  name: z.string().trim().min(1).max(200),
  kind: z.enum(ATTACHMENT_KINDS),
  size: z.number().int().min(0).max(MAX_FILE_BYTES),
  charCount: z.number().int().min(0),
  lineCount: z.number().int().min(0),
  chunks: z.array(ChunkSchema).max(MAX_CHUNKS_PER_FILE),
});
export type ParsedAttachment = z.infer<typeof ParsedAttachmentSchema>;

export type ParseResult = { ok: true; parsed: ParsedAttachment } | { ok: false; error: string };

export function detectKind(name: string): AttachmentKind | null {
  const ext = name.toLowerCase().split('.').pop();
  if (ext === 'txt') return 'txt';
  if (ext === 'md' || ext === 'markdown') return 'md';
  return null;
}

// Splits on line boundaries into chunks of roughly CHUNK_CHARS, keeping line numbers for citations.
export function chunkText(text: string): { chunks: Chunk[]; lineCount: number } {
  const lines = text.split(/\r\n|\n|\r/);
  const chunks: Chunk[] = [];
  let buf: string[] = [];
  let size = 0;
  let start = 1;
  let end = 0;
  const flush = () => {
    if (!buf.length) return;
    chunks.push({ index: chunks.length, text: buf.join('\n'), startLine: start, endLine: end });
    buf = [];
    size = 0;
  };
  lines.forEach((line, i) => {
    const n = i + 1;
    if (line.length > CHUNK_CHARS) {
      // A very long line is split into single-line chunks so every chunk stays bounded.
      flush();
      for (let off = 0; off < line.length; off += CHUNK_CHARS) {
        chunks.push({ index: chunks.length, text: line.slice(off, off + CHUNK_CHARS), startLine: n, endLine: n });
      }
      return;
    }
    if (buf.length && size + line.length + 1 > CHUNK_CHARS) flush();
    if (!buf.length) start = n;
    buf.push(line);
    size += line.length + 1;
    end = n;
  });
  flush();
  return { chunks, lineCount: lines.length };
}

export function chunksToText(chunks: Chunk[]): string {
  let out = '';
  chunks.forEach((c, i) => {
    const prev = chunks[i - 1];
    // Pieces of one over-long line were split into single-line chunks; rejoin them without a newline.
    const sameLine = prev && prev.endLine === c.startLine && prev.startLine === prev.endLine && c.startLine === c.endLine;
    out += (i === 0 ? '' : sameLine ? '' : '\n') + c.text;
  });
  return out;
}

export function parseTextContent(name: string, size: number, bytes: ArrayBuffer): ParseResult {
  const kind = detectKind(name);
  if (!kind) return { ok: false, error: `"${name}" is not supported. Only .txt and .md files can be attached.` };
  if (size > MAX_FILE_BYTES) return { ok: false, error: `"${name}" is larger than 25 MB.` };
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return { ok: false, error: `"${name}" is not valid UTF-8 text.` };
  }
  if (text.includes('\u0000')) return { ok: false, error: `"${name}" looks like a binary file.` };
  const { chunks, lineCount } = chunkText(text);
  if (chunks.length > MAX_CHUNKS_PER_FILE) {
    return { ok: false, error: `"${name}" is too long to attach. Try a smaller file.` };
  }
  return { ok: true, parsed: { name, kind, size, charCount: text.length, lineCount, chunks } };
}

export interface LineHit {
  line: number;
  text: string;
}

// Case-insensitive search over chunks; returns matching lines with line numbers.
export function searchChunks(chunks: Chunk[], query: string, limit: number): LineHit[] {
  const q = query.toLowerCase();
  const hits: LineHit[] = [];
  for (const c of chunks) {
    const lines = c.text.split('\n');
    for (let i = 0; i < lines.length && hits.length < limit; i++) {
      const line = lines[i]!;
      if (line.toLowerCase().includes(q)) hits.push({ line: c.startLine + i, text: line.slice(0, 300) });
    }
    if (hits.length >= limit) break;
  }
  return hits;
}

// Returns lines [startLine, endLine] from the chunks, capped at maxChars; `next` is where to continue.
export function readLines(
  chunks: Chunk[],
  startLine: number,
  endLine: number,
  maxChars: number,
): { text: string; from: number; to: number; next?: number } {
  const out: string[] = [];
  let used = 0;
  let last = startLine - 1;
  for (const c of chunks) {
    if (c.endLine < startLine || c.startLine > endLine) continue;
    const lines = c.text.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const n = c.startLine + i;
      if (n < startLine || n > endLine) continue;
      const line = lines[i]!;
      if (used + line.length > maxChars && out.length) return { text: out.join('\n'), from: startLine, to: last, next: n };
      out.push(line.slice(0, maxChars));
      used += line.length + 1;
      last = n;
    }
  }
  return { text: out.join('\n'), from: startLine, to: last };
}
