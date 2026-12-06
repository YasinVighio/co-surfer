import { z } from 'zod';
import { elementLine } from '@/shared/snapshot';
import { searchSource } from './search_page_source';
import { originOfUrl, type SkillContext, type SkillResult, type Mode, type Risk } from './types';

export const description =
  'Search the page for controls by words, matching the control\'s own label, the item or card it belongs to ("near"), its region, and hints such as "cart". Use it for things like "remove blue widget", "cart", "add to cart sneakers". Hidden controls are included (marked hidden) so you know what to open or reveal first.';
export const schema = z.object({
  query: z.string().trim().min(1).max(200),
  role: z.string().trim().max(40).optional(),
  tabId: z.number().int().optional(),
  includeHidden: z.boolean().optional(),
});
export const risk: Risk = 'read';
export const modes: Mode[] = ['ask', 'explore', 'agent'];

const LIMIT = 25;

export async function handler(args: z.infer<typeof schema>, ctx: SkillContext): Promise<SkillResult> {
  const tabId = args.tabId ?? (await ctx.tabs.resolveActiveTabId());
  const { snapshot, title } = await ctx.tabs.readSnapshot(tabId);
  const words = args.query.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
  const wanted = words.length ? words : [args.query.toLowerCase()];

  const scored = snapshot.elements
    .map((e, order) => {
      const hay = `${e.label} ${e.context ?? ''} ${e.hint ?? ''} ${e.region ?? ''} ${e.role}`.toLowerCase();
      // A word in the control's own label or hint counts more than one found in the item around it.
      const own = `${e.label} ${e.hint ?? ''}`.toLowerCase();
      const score = wanted.reduce((s, w) => s + (own.includes(w) ? 2 : hay.includes(w) ? 1 : 0), 0);
      return { e, order, score };
    })
    .filter((x) => x.score > 0)
    .filter((x) => !args.role || x.e.role.toLowerCase() === args.role.toLowerCase())
    .filter((x) => args.includeHidden !== false || x.e.visible)
    .sort((a, b) => b.score - a.score || a.order - b.order);

  // Nothing in the snapshot: look in the page source (hidden nodes, attributes, scripts) before giving up.
  const fromSource = scored.length ? '' : await searchSource(ctx, tabId, args.query);
  const lines = scored.slice(0, LIMIT).map((x) => elementLine(x.e));
  const more = scored.length > LIMIT ? `\n(${scored.length - LIMIT} more not shown)` : '';
  return {
    ok: true,
    kind: 'tab',
    source: `tab ${tabId}: ${title}`,
    origin: originOfUrl(snapshot.url),
    text: lines.length
      ? `${lines.join('\n')}${more}\nPick the control whose "near" text matches the item you mean.`
      : fromSource
        ? `Not in the visible controls, but found in the page source:\n${fromSource}\nHidden ones must be revealed first (use inspect_element to see what opens them).`
        : 'No matching elements in the controls or the page source. Try other words (for example synonyms like cart, basket, bag), open the menu that might contain it, scroll to load more, or read the page.',
  };
}
