import { z } from 'zod';
import { PlanInputSchema, type Answer } from '@/shared/tasks';
import { fail, type Mode, type Risk, type SkillContext, type SkillResult, type Suspend } from './types';

export const description =
  'Show the user an ordered plan (each step with its intent and risk: read, write, or irreversible) for approval, editing, or rejection. Call this once before carrying out a multi-step task, then follow the approved plan.';
export const schema = PlanInputSchema;
export const risk: Risk = 'read';
export const modes: Mode[] = ['agent'];

export async function handler(args: z.infer<typeof schema>, ctx: SkillContext): Promise<SkillResult | Suspend> {
  // FR-COP-05: "auto-start plan" skips the card only when every step is read-only.
  if (ctx.settings.planAutoStart && args.steps.every((s) => s.risk === 'read')) {
    return { ok: true, kind: 'user', source: 'present_plan', summary: 'Plan auto-started', text: 'Plan auto-approved (all steps read-only). Proceed.' };
  }
  return { suspend: { kind: 'plan', steps: args.steps } };
}

export function resume(answer: Answer): SkillResult {
  if (answer.kind === 'skip') {
    return { ok: true, kind: 'user', source: 'present_plan', summary: 'Plan skipped', text: 'The user skipped the plan card. Proceed carefully; actions still need approval.' };
  }
  if (answer.kind !== 'plan') return fail('Unexpected answer.');
  if (answer.decision === 'reject') {
    return { ok: true, kind: 'user', source: 'present_plan', summary: 'Plan rejected', text: 'The user rejected the plan. Do not carry it out; ask what they want instead.' };
  }
  const edited = answer.steps?.length ? ` The user edited the steps; follow these instead:\n${answer.steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}` : '';
  return { ok: true, kind: 'user', source: 'present_plan', summary: answer.steps?.length ? 'Plan approved with edits' : 'Plan approved', text: `The user approved the plan.${edited}` };
}
