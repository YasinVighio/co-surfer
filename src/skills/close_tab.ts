import { z } from 'zod';
import type { Mode, Preview, Risk, SkillContext, SkillResult } from './types';

export const description = 'Close a tab by id. Always needs the user\'s approval because unsaved work in the tab can be lost.';
export const schema = z.object({ tabId: z.number().int() });
export const risk: Risk = 'irreversible';
export const modes: Mode[] = ['agent'];

export async function preview(args: z.infer<typeof schema>, ctx: SkillContext): Promise<Preview> {
  const tab = await ctx.tabs.describeTab(args.tabId);
  return { risk: 'irreversible', action: 'Close a tab', target: tab.title || tab.url, origin: tab.origin };
}

export async function handler(args: z.infer<typeof schema>, ctx: SkillContext): Promise<SkillResult> {
  await ctx.tabs.closeTab(args.tabId);
  return { ok: true, kind: 'tool', source: 'close_tab', summary: `Closed tab ${args.tabId}`, text: `Closed tab ${args.tabId}.` };
}
