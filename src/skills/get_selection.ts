import { z } from 'zod';
import type { SkillContext, SkillResult, Mode, Risk } from './types';

export const description = "Return the user's current text selection on an included tab (default: the active tab).";
export const schema = z.object({ tabId: z.number().int().optional() });
export const risk: Risk = 'read';
export const modes: Mode[] = ['ask', 'explore', 'agent'];

export async function handler(args: z.infer<typeof schema>, ctx: SkillContext): Promise<SkillResult> {
  const tabId = args.tabId ?? (await ctx.tabs.resolveActiveTabId());
  const text = await ctx.tabs.readSelection(tabId);
  const origin = (await ctx.tabs.tabInfo(tabId)).origin;
  return { ok: true, kind: 'selection', source: `tab ${tabId} selection`, origin, text: text || 'No text is selected.' };
}
