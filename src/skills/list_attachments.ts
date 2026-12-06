import { z } from 'zod';
import type { SkillContext, SkillResult, Mode, Risk } from './types';

export const description = 'List attached files: id, name, type, size, and line count. Use the id with read_attachment or search_attachment.';
export const schema = z.object({});
export const risk: Risk = 'read';
export const modes: Mode[] = ['ask', 'explore', 'agent'];

export async function handler(_args: z.infer<typeof schema>, ctx: SkillContext): Promise<SkillResult> {
  const files = await ctx.attachments.list();
  const lines = files.map((f) => `${f.id} | ${f.name} | ${f.kind} | ${f.size} bytes | ${f.lineCount} lines`);
  return { ok: true, kind: 'tool', source: 'list_attachments', text: lines.join('\n') || 'No files are attached.' };
}
