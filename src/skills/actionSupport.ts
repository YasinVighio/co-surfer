import { matchesDenylist } from '@/shared/denylist';
import { PrepareFactsSchema, type ContentRequest, type PrepareFacts } from '@/shared/messages';
import { SkillError } from '@/background/context/tabs';
import type { SkillContext } from './types';

// Shared helpers for action skills (not a skill itself).

export const targetTab = (tabId: number | undefined, ctx: SkillContext): Promise<number> =>
  tabId !== undefined ? Promise.resolve(tabId) : ctx.tabs.resolveActiveTabId();

type PrepareReq = Extract<ContentRequest, { type: 'content.prepare' }>;

// Resolves the target and highlights it without changing anything. Refuses disabled elements and,
// unless the user enabled the site for it, password, card, and one-time-code fields (FR-AGT-10).
export async function prepareTarget(
  ctx: SkillContext,
  tabId: number,
  req: Omit<PrepareReq, 'type'>,
): Promise<PrepareFacts> {
  const facts = PrepareFactsSchema.parse(await ctx.tabs.act(tabId, { type: 'content.prepare', ...req }));
  if (facts.disabled) throw new SkillError('That element is disabled.');
  if (facts.sensitive) {
    const host = (() => {
      try {
        return new URL(facts.pageOrigin).hostname;
      } catch {
        return '';
      }
    })();
    if (!host || !matchesDenylist(host, ctx.settings.sensitiveFieldSites)) {
      throw new SkillError(
        'This looks like a password, card, or one-time-code field. I will not type into it; ask the user to fill it in themselves.',
      );
    }
  }
  return facts;
}

export async function clearHighlight(ctx: SkillContext, tabId: number): Promise<void> {
  try {
    await ctx.tabs.act(tabId, { type: 'content.clear' });
  } catch {
    // The page may have navigated; nothing left to clear.
  }
}

export function describeOutcome(r: { url: string; title: string; navigated: boolean }): string {
  return r.navigated ? `Page navigated to ${r.url} (title: ${r.title}).` : `Still on ${r.url}.`;
}
