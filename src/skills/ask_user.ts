import { z } from 'zod';
import { AskInputSchema, normalizeQuestion, type Answer } from '@/shared/tasks';
import { fail, type Mode, type Risk, type SkillContext, type SkillResult, type Suspend } from './types';

export const description =
  'Ask the user 1 to 4 related questions in one card (single choice, multiple choice, text, number, or yes/no). Choice questions need 2 to 4 options with the recommended one marked. Ask only when the answer cannot be found on the page, in tabs, or in files, and when the choice changes the outcome.';
export const schema = AskInputSchema;
export const risk: Risk = 'read';
export const modes: Mode[] = ['ask', 'explore', 'agent'];

export async function handler(args: z.infer<typeof schema>, ctx: SkillContext): Promise<SkillResult | Suspend> {
  // FR-ASK-08: past the budget, proceed with stated assumptions (approvals are separate and never capped).
  if (ctx.task.questionsAsked >= ctx.settings.questionBudget) {
    return fail('The question budget is used up. Proceed with sensible defaults and state your assumptions.');
  }
  return { suspend: { kind: 'ask', questions: args.questions.map(normalizeQuestion) } };
}

// FR-ASK-09: answers come back as structured data, or as skipped.
export function resume(answer: Answer, args: z.infer<typeof schema>): SkillResult {
  if (answer.kind === 'skip') {
    return { ok: true, kind: 'user', source: 'ask_user', summary: 'Question skipped', text: 'The user skipped the question. Proceed with a stated assumption.' };
  }
  if (answer.kind !== 'answers') return fail('Unexpected answer.');
  const out = args.questions.map((q) => {
    const values = answer.answers.find((a) => a.id === q.id)?.values ?? [];
    const cleaned = q.type === 'number' ? values.map((v) => (Number.isFinite(Number(v)) ? String(Number(v)) : v)) : values;
    return { id: q.id, question: q.prompt, answer: q.type === 'multi_choice' ? cleaned : (cleaned[0] ?? null) };
  });
  return { ok: true, kind: 'user', source: 'ask_user', summary: 'Answered by the user', text: JSON.stringify({ answers: out }) };
}
