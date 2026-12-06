import { z } from 'zod';
import { snapshotToText } from '@/shared/snapshot';
import type { SkillContext, SkillResult, Mode, Risk } from './types';
import { originOfUrl } from './types';

export const description =
  'Read a simplified snapshot of the active tab (or a specified included tab): title, URL, headings, visible text, numbered interactive elements, forms. Cite as [tab <id>].';
export const schema = z.object({ tabId: z.number().int().optional() });
export const risk: Risk = 'read';
export const modes: Mode[] = ['ask', 'explore', 'agent'];

export async function handler(args: z.infer<typeof schema>, ctx: SkillContext): Promise<SkillResult> {
  const tabId = args.tabId ?? (await ctx.tabs.resolveActiveTabId());
  const { snapshot, title, maxChars } = await ctx.tabs.readSnapshot(tabId);
  return { ok: true, kind: 'tab', source: `tab ${tabId}: ${title}`, origin: originOfUrl(snapshot.url), text: snapshotToText(snapshot, maxChars) };
}
