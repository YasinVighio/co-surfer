import { z } from 'zod';
import { readNetwork } from '@/background/devtools';
import { originOfUrl, type Mode, type Risk, type SkillContext, type SkillResult } from './types';

export const description =
  'DevTools network log: recent requests of the tab with method, URL path, status, and failures (no headers, bodies, or query values). Needs "Developer tools access" in Settings. Capture starts on first use, so repeat the action and call again.';
export const schema = z.object({
  failedOnly: z.boolean().optional(),
  filter: z.string().trim().max(100).optional(),
  tabId: z.number().int().optional(),
});
export const risk: Risk = 'read';
export const modes: Mode[] = ['ask', 'explore', 'agent'];

export async function handler(args: z.infer<typeof schema>, ctx: SkillContext): Promise<SkillResult> {
  const tabId = args.tabId ?? (await ctx.tabs.resolveActiveTabId());
  const info = await ctx.tabs.tabInfo(tabId);
  const text = await readNetwork(ctx.settings, tabId, { failedOnly: args.failedOnly ?? false, ...(args.filter ? { filter: args.filter } : {}) });
  return { ok: true, kind: 'tab', source: `tab ${tabId}: ${info.title} (network)`, origin: originOfUrl(info.url), summary: 'Read network log', text };
}
