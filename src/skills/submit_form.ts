import { z } from 'zod';
import { classifyElement } from '@/shared/risk';
import { clearHighlight, describeOutcome, prepareTarget, targetTab } from './actionSupport';
import type { Mode, Preview, Risk, SkillContext, SkillResult } from './types';

export const description =
  'Submit a form by its form id (from read_page forms), after filling its fields. The result is a page change; read the page again. Submitting needs the user\'s approval.';
export const schema = z.object({ formId: z.string().min(1).max(20), tabId: z.number().int().optional() });
export const risk: Risk = 'write';
export const modes: Mode[] = ['agent'];

export async function preview(args: z.infer<typeof schema>, ctx: SkillContext): Promise<Preview> {
  const tabId = await targetTab(args.tabId, ctx);
  const facts = await prepareTarget(ctx, tabId, { action: 'submit', formId: args.formId });
  return {
    risk: classifyElement('submit', facts),
    action: `Submit form${facts.label ? ` ("${facts.label}")` : ''}`,
    target: `${(facts.formMethod ?? 'get').toUpperCase()} form`,
    origin: facts.pageOrigin,
  };
}

export async function handler(args: z.infer<typeof schema>, ctx: SkillContext): Promise<SkillResult> {
  const tabId = await targetTab(args.tabId, ctx);
  const before = (await ctx.tabs.tabInfo(tabId)).url;
  await ctx.tabs.act(tabId, { type: 'content.execute', action: 'submit', formId: args.formId });
  const after = await ctx.tabs.settle(tabId, before);
  await clearHighlight(ctx, tabId);
  return {
    ok: true,
    kind: 'tool',
    source: 'submit_form',
    summary: `Submitted form${after.navigated ? ' (page changed)' : ''}`,
    text: `Submitted the form. ${describeOutcome(after)} Read the page again to confirm the result.`,
  };
}
