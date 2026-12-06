import { z } from 'zod';
import { searchChunks } from '@/shared/attachments';
import { fail, type SkillContext, type SkillResult, type Mode, type Risk } from './types';

export const description =
  'Search an attached file (case-insensitive) and return matching lines with line numbers. Cite as [file <name>:L<line>].';
export const schema = z.object({
  attachmentId: z.string().max(64),
  query: z.string().trim().min(1).max(200),
});
export const risk: Risk = 'read';
export const modes: Mode[] = ['ask', 'explore', 'agent'];

const LIMIT = 20;

export async function handler(args: z.infer<typeof schema>, ctx: SkillContext): Promise<SkillResult> {
  const meta = await ctx.attachments.get(args.attachmentId);
  if (!meta) return fail('No attachment with that id. Use list_attachments.');
  const hits = searchChunks(await ctx.attachments.chunks(meta.id), args.query, LIMIT);
  const text = hits.length ? hits.map((h) => `L${h.line}: ${h.text}`).join('\n') : 'No matches.';
  return { ok: true, kind: 'file', source: `file ${meta.name}`, text };
}
