import { z } from 'zod';
import type { SkillContext, SkillResult, Mode, Risk } from './types';

export const description =
  'Show which tabs are currently included in context, with when each was last read and flags (navigated, closed, blocked). Check this before reading a tab.';
export const schema = z.object({});
export const risk: Risk = 'read';
export const modes: Mode[] = ['ask', 'explore', 'agent'];

export async function handler(_args: z.infer<typeof schema>, ctx: SkillContext): Promise<SkillResult> {
  const chips = await ctx.tabs.chips();
  const lines = chips.map((c) => {
    const age = c.lastReadAt ? `read ${Math.round((Date.now() - c.lastReadAt) / 1000)}s ago` : 'not read yet';
    const flags = [...c.flags, ...(c.blocked ? ['blocked'] : [])];
    return `[tab ${c.tabId}] "${c.title}" ${c.url}${c.active ? ' (active)' : ''}; ${age}${flags.length ? `; ${flags.join(', ')}` : ''}`;
  });
  return { ok: true, kind: 'tool', source: 'get_tab_context', text: lines.join('\n') || 'No tabs are included in context.' };
}
