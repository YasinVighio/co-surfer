import type { ChatMessage } from './model/provider';

// Results longer than this (page reads, searches, log dumps) are the bulk of what is re-sent to the
// model on every step.
const BULKY = 1200;

// The model is re-sent the whole task history each step. Element ids in an old page read are stale
// after the next action anyway, so only the most recent bulky results are kept in full; older ones
// become a one-line stub (their short summary stays, and the tool can simply be called again).
// Stored history is untouched; this only shapes what is sent.
export function compactForModel(history: ChatMessage[], keepFull = 2): ChatMessage[] {
  const bulky: number[] = [];
  history.forEach((m, i) => {
    if (m.role === 'tool' && m.content.length > BULKY) bulky.push(i);
  });
  const drop = new Set(bulky.slice(0, Math.max(0, bulky.length - keepFull)));
  if (!drop.size) return history;
  return history.map((m, i) =>
    drop.has(i) && m.role === 'tool'
      ? { ...m, content: `[Earlier result omitted to save tokens${m.summary ? `: ${m.summary}` : ''}. Call the tool again if you still need it.]` }
      : m,
  );
}
