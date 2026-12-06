import { z } from 'zod';
import { userNamedHost } from '@/shared/risk';
import { targetTab } from './actionSupport';
import { originOfUrl, type Mode, type Preview, type Risk, type SkillContext, type SkillResult } from './types';

export const description =
  'Open a URL in an included tab (default: the active tab) and wait for it to load. Only http(s). Going to a site the user did not name needs their approval.';
export const schema = z.object({ url: z.string().min(1).max(2000), tabId: z.number().int().optional() });
export const risk: Risk = 'read';
export const modes: Mode[] = ['agent'];

export async function preview(args: z.infer<typeof schema>, ctx: SkillContext): Promise<Preview> {
  const dest = await ctx.tabs.checkDestination(args.url);
  const tabId = await targetTab(args.tabId, ctx);
  const from = (await ctx.tabs.tabInfo(tabId)).origin;
  // Same-site moves and sites the user named are plain navigation; anything else is a write.
  const plain = dest.origin === from || userNamedHost(dest.hostname, ctx.userText);
  return { risk: plain ? 'read' : 'write', action: 'Navigate to another site', target: dest.href, origin: dest.origin };
}

export async function handler(args: z.infer<typeof schema>, ctx: SkillContext): Promise<SkillResult> {
  const tabId = await targetTab(args.tabId, ctx);
  const r = await ctx.tabs.navigate(tabId, args.url);
  const text = `Navigated to ${r.url} (title: ${r.title}). Read the page to see its content.`;
  return { ok: true, kind: 'tool', source: 'navigate_to', summary: `Opened ${originOfUrl(r.url) || r.url}`, text };
}
