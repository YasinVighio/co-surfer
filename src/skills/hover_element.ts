import { z } from 'zod';
import { devToolsReady, moveMouse } from '@/background/devtools';
import { clearHighlight, prepareTarget, targetTab } from './actionSupport';
import type { Mode, Preview, Risk, SkillContext, SkillResult } from './types';

export const description =
  'Move the mouse over a visible element by id, the way a person hovers to open a dropdown or reveal a hidden button on a card. Then read the page again to see what appeared. If nothing appears, the menu may open on click instead.';
export const schema = z.object({ elementId: z.string().min(1).max(20), tabId: z.number().int().optional() });
export const risk: Risk = 'read';
export const modes: Mode[] = ['agent'];

export async function preview(args: z.infer<typeof schema>, ctx: SkillContext): Promise<Preview> {
  const tabId = await targetTab(args.tabId, ctx);
  const facts = await prepareTarget(ctx, tabId, { action: 'hover', elementId: args.elementId });
  return { risk: 'read', action: `Hover over "${facts.label || facts.role}"`, origin: facts.pageOrigin };
}

export async function handler(args: z.infer<typeof schema>, ctx: SkillContext): Promise<SkillResult> {
  const tabId = await targetTab(args.tabId, ctx);
  const before = (await ctx.tabs.tabInfo(tabId)).url;
  // With developer tools access the real mouse is moved, which also opens pure-CSS hover menus.
  if (await devToolsReady(ctx.settings)) {
    try {
      const pos = z.object({ x: z.number(), y: z.number() }).parse(await ctx.tabs.act(tabId, { type: 'content.locate', elementId: args.elementId }));
      await moveMouse(tabId, pos.x, pos.y);
      await ctx.tabs.settle(tabId, before);
      await clearHighlight(ctx, tabId);
      return { ok: true, kind: 'tool', source: 'hover_element', summary: `Hovered ${args.elementId} (real mouse)`, text: 'Moved the real mouse over the element. Read the page again to see any menu or button that appeared.' };
    } catch {
      // Fall back to simulated hover events below.
    }
  }
  const res = (await ctx.tabs.act(tabId, { type: 'content.execute', action: 'hover', elementId: args.elementId })) as { hovered?: string };
  await ctx.tabs.settle(tabId, before);
  await clearHighlight(ctx, tabId);
  const what = res.hovered ? `"${res.hovered}"` : args.elementId;
  return {
    ok: true,
    kind: 'tool',
    source: 'hover_element',
    summary: `Hovered ${what}`,
    text: `Hovered over ${what}. Read the page again to see any menu or button that appeared. Pure-CSS hover effects cannot be triggered from here; if nothing appeared, try clicking the element or its menu button instead.`,
  };
}
