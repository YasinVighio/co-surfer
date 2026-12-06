import { z } from 'zod';
import { snapshotToText } from '@/shared/snapshot';
import type { SkillContext, SkillResult, Mode, Risk } from './types';
import { originOfUrl } from './types';

export const description =
  'Read a snapshot of an included tab by id: headings, visible text, interactive elements, forms. Always reads fresh. Fails for tabs the user has not included. Cite as [tab <id>].';
export const schema = z.object({ tabId: z.number().int() });
export const risk: Risk = 'read';
export const modes: Mode[] = ['ask', 'explore', 'agent'];

export async function handler(args: z.infer<typeof schema>, ctx: SkillContext): Promise<SkillResult> {
  const { snapshot, title, maxChars } = await ctx.tabs.readSnapshot(args.tabId);
  return { ok: true, kind: 'tab', source: `tab ${args.tabId}: ${title}`, origin: originOfUrl(snapshot.url), text: snapshotToText(snapshot, maxChars) };
}
