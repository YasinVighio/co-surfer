import { z } from 'zod';
import { originOfUrl, type Mode, type Risk, type SkillContext, type SkillResult } from './types';

export const description =
  'Inspect one element by id like the browser\'s Elements panel: its markup, size, styles, whether it is hidden and why, whether something covers it, and which controls open it. Use it when a click fails or a control is hidden, to learn what to do first.';
export const schema = z.object({ elementId: z.string().min(1).max(20), tabId: z.number().int().optional() });
export const risk: Risk = 'read';
export const modes: Mode[] = ['ask', 'explore', 'agent'];

export async function handler(args: z.infer<typeof schema>, ctx: SkillContext): Promise<SkillResult> {
  const tabId = args.tabId ?? (await ctx.tabs.resolveActiveTabId());
  const info = await ctx.tabs.tabInfo(tabId);
  const res = z.object({ text: z.string().max(4000) }).parse(await ctx.tabs.act(tabId, { type: 'content.inspect', elementId: args.elementId }));
  return { ok: true, kind: 'tab', source: `tab ${tabId}: ${info.title} (inspect ${args.elementId})`, origin: originOfUrl(info.url), summary: `Inspected ${args.elementId}`, text: res.text };
}
