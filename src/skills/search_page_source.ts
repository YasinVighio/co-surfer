import { z } from 'zod';
import { SearchResultSchema, sourceMatchLine } from '@/shared/snapshot';
import { originOfUrl, type Mode, type Risk, type SkillContext, type SkillResult } from './types';

export const description =
  'Search the page\'s underlying source (the full DOM, including hidden nodes, attribute values such as aria-label, id, class, data-*, inline scripts and JSON, open shadow roots, same-origin iframes) for a word or phrase. Use it when read_page and find_elements do not show the control you need. Matches that belong to a control come with an id you can click or inspect; hidden ones must be revealed first (inspect_element tells you what opens them).';
export const schema = z.object({
  query: z.string().trim().min(1).max(200),
  tabId: z.number().int().optional(),
});
export const risk: Risk = 'read';
export const modes: Mode[] = ['ask', 'explore', 'agent'];

export async function searchSource(ctx: SkillContext, tabId: number, query: string): Promise<string> {
  const res = SearchResultSchema.parse(await ctx.tabs.act(tabId, { type: 'content.search', query, max: 10 }));
  if (!res.matches.length) return '';
  const more = res.total > res.matches.length ? `\n(${res.total - res.matches.length} more not shown; use more specific words)` : '';
  return `${res.matches.map(sourceMatchLine).join('\n')}${more}`;
}

export async function handler(args: z.infer<typeof schema>, ctx: SkillContext): Promise<SkillResult> {
  const tabId = args.tabId ?? (await ctx.tabs.resolveActiveTabId());
  const info = await ctx.tabs.tabInfo(tabId);
  const text = await searchSource(ctx, tabId, args.query);
  return {
    ok: true,
    kind: 'tab',
    source: `tab ${tabId}: ${info.title} (source search)`,
    origin: originOfUrl(info.url),
    summary: text ? `Source search: matches for "${args.query}"` : `Source search: no match for "${args.query}"`,
    text: text || 'Nothing in the page source matches. Try synonyms or a shorter word, scroll to load more, or the content may load later (wait_for) or be in a cross-origin frame that cannot be read.',
  };
}
