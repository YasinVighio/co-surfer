import { z } from 'zod';
import { targetTab } from './actionSupport';
import type { Mode, Risk, SkillContext, SkillResult } from './types';

export const description = 'Go back one page in an included tab (default: the active tab).';
export const schema = z.object({ tabId: z.number().int().optional() });
export const risk: Risk = 'read';
export const modes: Mode[] = ['agent'];

export async function handler(args: z.infer<typeof schema>, ctx: SkillContext): Promise<SkillResult> {
  const tabId = await targetTab(args.tabId, ctx);
  const r = await ctx.tabs.goBack(tabId);
  return { ok: true, kind: 'tool', source: 'go_back', summary: 'Went back', text: `Went back to ${r.url} (title: ${r.title}).` };
}
