import { z } from 'zod';
import { targetTab } from './actionSupport';
import type { Mode, Risk, SkillContext, SkillResult } from './types';

export const description =
  'Wait for text to appear on the page (up to 10 seconds) or simply pause for some milliseconds. Use after actions that load content.';
export const schema = z.object({
  text: z.string().min(1).max(200).optional(),
  ms: z.number().int().min(0).max(10_000).optional(),
  tabId: z.number().int().optional(),
});
export const risk: Risk = 'read';
export const modes: Mode[] = ['agent'];

export async function handler(args: z.infer<typeof schema>, ctx: SkillContext): Promise<SkillResult> {
  const tabId = await targetTab(args.tabId, ctx);
  const res = (await ctx.tabs.act(tabId, {
    type: 'content.wait',
    ...(args.text ? { text: args.text } : {}),
    ...(args.ms !== undefined ? { ms: args.ms } : {}),
  })) as { found: boolean };
  const text = args.text ? (res.found ? 'The text appeared.' : 'The text did not appear in time.') : 'Waited.';
  return { ok: true, kind: 'tool', source: 'wait_for', summary: text, text };
}
