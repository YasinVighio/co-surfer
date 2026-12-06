import { z } from 'zod';
import { targetTab } from './actionSupport';
import type { Mode, Risk, SkillContext, SkillResult } from './types';

export const description = 'Scroll the page up, down, to the top or bottom, or scroll an element (by id) into view.';
export const schema = z.object({
  direction: z.enum(['up', 'down', 'top', 'bottom']).optional(),
  elementId: z.string().min(1).max(20).optional(),
  tabId: z.number().int().optional(),
});
export const risk: Risk = 'read';
export const modes: Mode[] = ['agent'];

export async function handler(args: z.infer<typeof schema>, ctx: SkillContext): Promise<SkillResult> {
  const tabId = await targetTab(args.tabId, ctx);
  const res = (await ctx.tabs.act(tabId, {
    type: 'content.scroll',
    ...(args.direction ? { direction: args.direction } : {}),
    ...(args.elementId ? { elementId: args.elementId } : {}),
  })) as { y: number; max: number };
  const text = `Scrolled. Position ${res.y} of ${res.max}${res.y >= res.max ? ' (bottom of the page)' : ''}.`;
  return { ok: true, kind: 'tool', source: 'scroll_page', summary: text, text };
}
