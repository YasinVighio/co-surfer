import { z } from 'zod';
import { clearHighlight, prepareTarget, targetTab } from './actionSupport';
import type { Mode, Preview, Risk, SkillContext, SkillResult } from './types';

export const description =
  'Type text into a text field by its element id (replaces existing text). Refuses password, card, and one-time-code fields. Always needs the user\'s approval unless they granted an allowance for this site.';
export const schema = z.object({
  elementId: z.string().min(1).max(20),
  text: z.string().max(5000),
  tabId: z.number().int().optional(),
});
export const risk: Risk = 'write';
export const modes: Mode[] = ['agent'];

export async function preview(args: z.infer<typeof schema>, ctx: SkillContext): Promise<Preview> {
  const tabId = await targetTab(args.tabId, ctx);
  const facts = await prepareTarget(ctx, tabId, { action: 'type', elementId: args.elementId });
  return {
    risk: 'write',
    action: `Type into "${facts.label || facts.role}"`,
    target: `${facts.role}${facts.label ? ` "${facts.label}"` : ''}`,
    values: args.text,
    origin: facts.pageOrigin,
    editable: { field: 'text', label: 'Text to type', value: args.text },
  };
}

export async function handler(args: z.infer<typeof schema>, ctx: SkillContext): Promise<SkillResult> {
  const tabId = await targetTab(args.tabId, ctx);
  const res = (await ctx.tabs.act(tabId, { type: 'content.execute', action: 'type', elementId: args.elementId, text: args.text })) as {
    typedChars?: number;
    label?: string;
  };
  await clearHighlight(ctx, tabId);
  const where = res.label ? `"${res.label}"` : args.elementId;
  return {
    ok: true,
    kind: 'tool',
    source: 'type_text',
    summary: `Typed ${res.typedChars ?? args.text.length} characters into ${where}`,
    text: `Typed ${res.typedChars ?? args.text.length} characters into ${where} and the page accepted them.`,
  };
}
