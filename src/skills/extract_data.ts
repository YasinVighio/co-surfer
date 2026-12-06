import { z } from 'zod';
import { extractionToText } from '@/shared/snapshot';
import type { SkillContext, SkillResult, Mode, Risk } from './types';

export const description =
  'Extract structured data (tables with headers and rows, and lists) from an included tab (default: the active tab). Returns the raw tables and lists; shape them to what the user asked for.';
export const schema = z.object({ tabId: z.number().int().optional() });
export const risk: Risk = 'read';
export const modes: Mode[] = ['ask', 'explore', 'agent'];

export async function handler(args: z.infer<typeof schema>, ctx: SkillContext): Promise<SkillResult> {
  const tabId = args.tabId ?? (await ctx.tabs.resolveActiveTabId());
  const data = await ctx.tabs.readExtraction(tabId);
  const origin = (await ctx.tabs.tabInfo(tabId)).origin;
  return { ok: true, kind: 'tab', source: `tab ${tabId}`, origin, text: extractionToText(data) };
}
