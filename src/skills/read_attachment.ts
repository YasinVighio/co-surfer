import { z } from 'zod';
import { readLines } from '@/shared/attachments';
import { fail, type SkillContext, type SkillResult, type Mode, type Risk } from './types';

export const description =
  'Read part of an attached file by line range (default: from line 1). Large files are returned in pieces; continue from the reported next line. Cite as [file <name>:L<from>-<to>].';
export const schema = z.object({
  attachmentId: z.string().max(64),
  startLine: z.number().int().min(1).optional(),
  endLine: z.number().int().min(1).optional(),
});
export const risk: Risk = 'read';
export const modes: Mode[] = ['ask', 'explore', 'agent'];

const MAX_CHARS = 6000;

export async function handler(args: z.infer<typeof schema>, ctx: SkillContext): Promise<SkillResult> {
  const meta = await ctx.attachments.get(args.attachmentId);
  if (!meta) return fail('No attachment with that id. Use list_attachments.');
  const start = args.startLine ?? 1;
  const end = args.endLine ?? Number.MAX_SAFE_INTEGER;
  if (end < start) return fail('endLine must not be before startLine.');
  const r = readLines(await ctx.attachments.chunks(meta.id), start, end, MAX_CHARS);
  if (!r.text) return fail(`The file has ${meta.lineCount} lines; nothing at that range.`);
  const tail = r.next ? `\n(continue from line ${r.next} of ${meta.lineCount})` : '';
  return { ok: true, kind: 'file', source: `file ${meta.name}:L${r.from}-${r.to}`, text: r.text + tail };
}
