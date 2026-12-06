import {
  MAX_FILES,
  ParsedAttachmentSchema,
  type AttachmentMeta,
  type Chunk,
  type ParsedAttachment,
} from '@/shared/attachments';
import { STORES, run, wrap } from './idb';

export class AttachmentError extends Error {}

export async function listAttachments(): Promise<AttachmentMeta[]> {
  const all = await run([STORES.attachments], 'readonly', (tx) => wrap(tx.objectStore(STORES.attachments).getAll()));
  return (all as AttachmentMeta[]).sort((a, b) => a.createdAt - b.createdAt);
}

export async function getAttachment(id: string): Promise<AttachmentMeta | null> {
  const meta = await run([STORES.attachments], 'readonly', (tx) => wrap(tx.objectStore(STORES.attachments).get(id)));
  return (meta as AttachmentMeta | undefined) ?? null;
}

export async function getChunks(id: string): Promise<Chunk[]> {
  const chunks = await run([STORES.chunks], 'readonly', (tx) =>
    wrap(tx.objectStore(STORES.chunks).index('byAttachment').getAll(id)),
  );
  return (chunks as (Chunk & { attachmentId: string })[]).sort((a, b) => a.index - b.index);
}

// FR-FIL-03 limits are enforced here regardless of what the panel checked.
export async function addAttachment(input: ParsedAttachment, maxTotalChars: number): Promise<AttachmentMeta> {
  const parsed = ParsedAttachmentSchema.parse(input);
  const existing = await listAttachments();
  if (existing.length >= MAX_FILES) throw new AttachmentError(`You can attach up to ${MAX_FILES} files. Remove one first.`);
  const used = existing.reduce((n, a) => n + a.charCount, 0);
  if (used + parsed.charCount > maxTotalChars) {
    throw new AttachmentError('Attached files exceed the text budget. Remove a file or attach a smaller one.');
  }
  const id = crypto.randomUUID();
  const meta: AttachmentMeta = {
    id,
    name: parsed.name,
    kind: parsed.kind,
    size: parsed.size,
    charCount: parsed.charCount,
    lineCount: parsed.lineCount,
    chunkCount: parsed.chunks.length,
    preview: (parsed.chunks[0]?.text ?? '').slice(0, 400),
    status: 'ready',
    createdAt: Date.now(),
  };
  await run([STORES.attachments, STORES.chunks], 'readwrite', (tx) => {
    tx.objectStore(STORES.attachments).put(meta);
    for (const c of parsed.chunks) tx.objectStore(STORES.chunks).put({ ...c, attachmentId: id });
  });
  return meta;
}

export async function removeAttachment(id: string): Promise<void> {
  await run([STORES.attachments, STORES.chunks], 'readwrite', async (tx) => {
    tx.objectStore(STORES.attachments).delete(id);
    const keys = await wrap(tx.objectStore(STORES.chunks).index('byAttachment').getAllKeys(id));
    for (const k of keys) tx.objectStore(STORES.chunks).delete(k);
  });
}

// FR-FIL-10: "clear all attachments".
export async function clearAttachments(): Promise<void> {
  await run([STORES.attachments, STORES.chunks], 'readwrite', (tx) => {
    tx.objectStore(STORES.attachments).clear();
    tx.objectStore(STORES.chunks).clear();
  });
}
