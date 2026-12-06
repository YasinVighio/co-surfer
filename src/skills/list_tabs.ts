import { z } from 'zod';
import type { SkillContext, SkillResult, Mode, Risk } from './types';

export const description =
  'List open tabs in the current window (id, title, URL, active flag). Reads no page content. Use it to see what is open; only tabs the user included can be read.';
export const schema = z.object({});
export const risk: Risk = 'read';
export const modes: Mode[] = ['ask', 'explore', 'agent'];

export async function handler(_args: z.infer<typeof schema>, ctx: SkillContext): Promise<SkillResult> {
  const tabs = await ctx.tabs.listTabs();
  const lines = tabs.map(
    (t) => `[tab ${t.tabId}] "${t.title}" ${t.url}${t.active ? ' (active)' : ''}${t.included ? ' (included)' : ''}${t.blocked ? ' (blocked)' : ''}`,
  );
  return { ok: true, kind: 'tool', source: 'list_tabs', text: lines.join('\n') || 'No tabs.' };
}
