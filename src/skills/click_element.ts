import { z } from 'zod';
import { classifyElement } from '@/shared/risk';
import { clearHighlight, describeOutcome, prepareTarget, targetTab } from './actionSupport';
import type { Mode, Preview, Risk, SkillContext, SkillResult } from './types';

export const description =
  'Click an element by its id from the latest read_page or find_elements. Re-read the page afterwards to see the result. Clicks that change state need the user\'s approval.';
export const schema = z.object({ elementId: z.string().min(1).max(20), tabId: z.number().int().optional() });
export const risk: Risk = 'read';
export const modes: Mode[] = ['agent'];

export async function preview(args: z.infer<typeof schema>, ctx: SkillContext): Promise<Preview> {
  const tabId = await targetTab(args.tabId, ctx);
  const facts = await prepareTarget(ctx, tabId, { action: 'click', elementId: args.elementId });
  return {
    risk: classifyElement('click', facts),
    action: `Click "${facts.label || facts.role}"`,
    target: `${facts.role}${facts.label ? ` "${facts.label}"` : ''}${facts.context ? ` near "${facts.context}"` : ''}`,
    origin: facts.pageOrigin,
  };
}

export async function handler(args: z.infer<typeof schema>, ctx: SkillContext): Promise<SkillResult> {
  const tabId = await targetTab(args.tabId, ctx);
  const before = (await ctx.tabs.tabInfo(tabId)).url;
  const res = (await ctx.tabs.act(tabId, { type: 'content.execute', action: 'click', elementId: args.elementId })) as { clicked?: string };
  const after = await ctx.tabs.settle(tabId, before);
  await clearHighlight(ctx, tabId);
  const label = res.clicked ? `"${res.clicked}"` : args.elementId;
  return {
    ok: true,
    kind: 'tool',
    source: 'click_element',
    summary: `Clicked ${label}${after.navigated ? ' (page changed)' : ''}`,
    text: `Clicked ${label}. ${describeOutcome(after)} Read the page again to see the current state.`,
  };
}
