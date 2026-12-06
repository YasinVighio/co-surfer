import { z } from 'zod';
import type { Mode, Risk, SkillContext, SkillResult } from './types';

export const description = 'Bring an existing tab (from list_tabs) to the front.';
export const schema = z.object({ tabId: z.number().int() });
export const risk: Risk = 'read';
export const modes: Mode[] = ['agent'];

export async function handler(args: z.infer<typeof schema>, ctx: SkillContext): Promise<SkillResult> {
  await ctx.tabs.switchTab(args.tabId);
  return { ok: true, kind: 'tool', source: 'switch_tab', summary: `Switched to tab ${args.tabId}`, text: `Switched to tab ${args.tabId}.` };
}
