import { z } from 'zod';
import { SkillError } from '@/background/context/tabs';
import { chunksToText } from '@/shared/attachments';
import { clearHighlight, prepareTarget, targetTab } from './actionSupport';
import { fail, type Mode, type Preview, type Risk, type SkillContext, type SkillResult } from './types';

export const description =
  "Attach one of the user's uploaded files (by attachment id) to a file input on the page (by element id). Always needs the user's approval, every time.";
export const schema = z.object({
  attachmentId: z.string().max(64),
  elementId: z.string().min(1).max(20),
  tabId: z.number().int().optional(),
});
export const risk: Risk = 'write';
export const modes: Mode[] = ['agent'];

const MIME = { txt: 'text/plain', md: 'text/markdown' } as const;

export async function preview(args: z.infer<typeof schema>, ctx: SkillContext): Promise<Preview> {
  const file = await ctx.attachments.get(args.attachmentId);
  if (!file) throw new SkillError('No attachment with that id. Use list_attachments.');
  const tabId = await targetTab(args.tabId, ctx);
  const facts = await prepareTarget(ctx, tabId, { action: 'attach', elementId: args.elementId });
  return {
    risk: 'write',
    action: `Upload a file to "${facts.label || 'a file input'}"`,
    target: `file input${facts.label ? ` "${facts.label}"` : ''}`,
    values: file.name,
    origin: facts.pageOrigin,
    alwaysApprove: true,
  };
}

export async function handler(args: z.infer<typeof schema>, ctx: SkillContext): Promise<SkillResult> {
  const file = await ctx.attachments.get(args.attachmentId);
  if (!file) return fail('No attachment with that id. Use list_attachments.');
  const tabId = await targetTab(args.tabId, ctx);
  const content = chunksToText(await ctx.attachments.chunks(file.id));
  await ctx.tabs.act(tabId, {
    type: 'content.execute',
    action: 'attach',
    elementId: args.elementId,
    file: { name: file.name, mime: MIME[file.kind], content },
  });
  await clearHighlight(ctx, tabId);
  return { ok: true, kind: 'tool', source: 'attach_file_to_input', summary: `Attached ${file.name}`, text: `Attached "${file.name}" to the file input.` };
}
