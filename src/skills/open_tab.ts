import { z } from 'zod';
import { userNamedHost } from '@/shared/risk';
import type { Mode, Preview, Risk, SkillContext, SkillResult } from './types';

export const description =
  'Open a URL in a new background tab and add it to the context so it can be read. Only http(s). Opening a site the user did not name needs their approval.';
export const schema = z.object({ url: z.string().min(1).max(2000) });
export const risk: Risk = 'read';
export const modes: Mode[] = ['agent'];

export async function preview(args: z.infer<typeof schema>, ctx: SkillContext): Promise<Preview> {
  const dest = await ctx.tabs.checkDestination(args.url);
  const plain = userNamedHost(dest.hostname, ctx.userText);
  return { risk: plain ? 'read' : 'write', action: 'Open a new tab', target: dest.href, origin: dest.origin };
}

export async function handler(args: z.infer<typeof schema>, ctx: SkillContext): Promise<SkillResult> {
  const r = await ctx.tabs.openTab(args.url);
  const note = r.notice ? ` Note: ${r.notice}` : ` It is now tab ${r.tabId} and is included in context.`;
  return { ok: true, kind: 'tool', source: 'open_tab', summary: `Opened tab ${r.tabId}`, text: `Opened ${r.url} (title: ${r.title}).${note}` };
}
