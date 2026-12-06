import { z } from 'zod';
import { clearHighlight, prepareTarget, targetTab } from './actionSupport';
import type { Mode, Preview, Risk, SkillContext, SkillResult } from './types';

export const description = 'Choose an option in a dropdown (select element) by its visible label or value.';
export const schema = z.object({
  elementId: z.string().min(1).max(20),
  option: z.string().min(1).max(300),
  tabId: z.number().int().optional(),
});
export const risk: Risk = 'write';
export const modes: Mode[] = ['agent'];

export async function preview(args: z.infer<typeof schema>, ctx: SkillContext): Promise<Preview> {
  const tabId = await targetTab(args.tabId, ctx);
  const facts = await prepareTarget(ctx, tabId, { action: 'select', elementId: args.elementId });
  return {
    risk: 'write',
    action: `Choose an option in "${facts.label || facts.role}"`,
    target: `dropdown${facts.label ? ` "${facts.label}"` : ''}${facts.context ? ` near "${facts.context}"` : ''}`,
    values: args.option,
    origin: facts.pageOrigin,
    editable: { field: 'option', label: 'Option', value: args.option },
  };
}

export async function handler(args: z.infer<typeof schema>, ctx: SkillContext): Promise<SkillResult> {
  const tabId = await targetTab(args.tabId, ctx);
  const res = (await ctx.tabs.act(tabId, { type: 'content.execute', action: 'select', elementId: args.elementId, option: args.option })) as {
    selected?: string;
    label?: string;
  };
  await clearHighlight(ctx, tabId);
  return {
    ok: true,
    kind: 'tool',
    source: 'select_option',
    summary: `Selected "${res.selected ?? args.option}"`,
    text: `Selected "${res.selected ?? args.option}"${res.label ? ` in "${res.label}"` : ''}.`,
  };
}
