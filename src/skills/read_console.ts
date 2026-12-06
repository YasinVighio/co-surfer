import { z } from 'zod';
import { readConsole } from '@/background/devtools';
import { originOfUrl, type Mode, type Risk, type SkillContext, type SkillResult } from './types';

export const description =
  'DevTools console: recent console messages and uncaught errors of the tab. Needs "Developer tools access" in Settings. Capture starts on first use, so repeat the action and call again to see new messages.';
export const schema = z.object({ level: z.enum(['all', 'warning', 'error']).optional(), tabId: z.number().int().optional() });
export const risk: Risk = 'read';
export const modes: Mode[] = ['ask', 'explore', 'agent'];

export async function handler(args: z.infer<typeof schema>, ctx: SkillContext): Promise<SkillResult> {
  const tabId = args.tabId ?? (await ctx.tabs.resolveActiveTabId());
  const info = await ctx.tabs.tabInfo(tabId);
  const text = await readConsole(ctx.settings, tabId, args.level ?? 'all');
  return { ok: true, kind: 'tab', source: `tab ${tabId}: ${info.title} (console)`, origin: originOfUrl(info.url), summary: 'Read console', text };
}
