import { z } from 'zod';

export const RiskSchema = z.enum(['read', 'write', 'irreversible']);
export type Risk = z.infer<typeof RiskSchema>;
export const MODES = ['ask', 'explore', 'agent'] as const;
export type Mode = (typeof MODES)[number];
export const ChatModeSchema = z.enum(['ask', 'agent']);

// ---- Questions (FR-ASK-02..05) -------------------------------------------------------------

export const OptionSchema = z.object({
  label: z.string().trim().min(1).max(100),
  description: z.string().max(200).optional(),
  recommended: z.boolean().optional(),
});

const QUESTION_TYPES = ['single_choice', 'multi_choice', 'text', 'number', 'confirm'] as const;

export const QuestionSchema = z
  .object({
    id: z.string().trim().min(1).max(40),
    type: z.enum(QUESTION_TYPES),
    prompt: z.string().trim().min(1).max(300),
    description: z.string().max(500).optional(),
    options: z.array(OptionSchema).min(2).max(4).optional(),
    allowOther: z.boolean().optional(),
  })
  .refine((q) => !(q.type === 'single_choice' || q.type === 'multi_choice') || !!q.options, {
    message: 'choice questions need 2 to 4 options',
  });
export type Question = z.infer<typeof QuestionSchema>;

// Input of the ask_user skill: up to 4 related questions in one card (FR-ASK-05).
export const AskInputSchema = z.object({ questions: z.array(QuestionSchema).min(1).max(4) });

// Recommended option first (FR-ASK-03); choice questions always allow "Other" (FR-ASK-04).
export function normalizeQuestion(q: Question): Question {
  const options = q.options && [...q.options].sort((a, b) => Number(!!b.recommended) - Number(!!a.recommended));
  return { ...q, ...(options ? { options } : {}), allowOther: q.type.endsWith('choice') ? true : q.allowOther };
}

// ---- Approvals and plans (FR-ASK-12, FR-COP-05, FR-COP-07) --------------------------------

export const ApprovalSchema = z.object({
  risk: RiskSchema,
  action: z.string().max(300),
  target: z.string().max(300).optional(),
  values: z.string().max(2000).optional(),
  origin: z.string().max(300),
  warning: z.string().max(400).optional(),
  editable: z.object({ label: z.string().max(100), value: z.string().max(2000) }).optional(),
  canAllow: z.boolean(),
});
export type Approval = z.infer<typeof ApprovalSchema>;

export const PlanStepSchema = z.object({ intent: z.string().trim().min(1).max(200), risk: RiskSchema.optional() });
export const PlanInputSchema = z.object({ steps: z.array(PlanStepSchema).min(1).max(20) });
export type PlanStep = z.infer<typeof PlanStepSchema>;

export const CardSchema = z.object({
  id: z.string().max(64),
  callId: z.string().max(200),
  kind: z.enum(['ask', 'approval', 'plan']),
  questions: z.array(QuestionSchema).optional(),
  approval: ApprovalSchema.optional(),
  plan: z.object({ steps: z.array(PlanStepSchema) }).optional(),
});
export type Card = z.infer<typeof CardSchema>;

export const AnswerSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('answers'),
    answers: z.array(z.object({ id: z.string().max(40), values: z.array(z.string().max(2000)).max(10) })).max(4),
  }),
  z.object({ kind: z.literal('skip') }),
  z.object({ kind: z.literal('cancel') }),
  z.object({
    kind: z.literal('approval'),
    decision: z.enum(['approve', 'deny']),
    edited: z.string().max(2000).optional(),
    allowance: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal('plan'),
    decision: z.enum(['approve', 'reject']),
    steps: z.array(z.string().trim().min(1).max(200)).max(20).optional(),
  }),
]);
export type Answer = z.infer<typeof AnswerSchema>;

export const TaskStatusSchema = z.enum(['idle', 'running', 'waiting_for_user', 'interrupted']);
export type TaskStatus = z.infer<typeof TaskStatusSchema>;

export const AllowanceSchema = z.object({
  id: z.string().max(64),
  origin: z.string().max(300),
  skill: z.string().max(60),
  expiresAt: z.number(),
});
export type Allowance = z.infer<typeof AllowanceSchema>;

export const ActionLogEntrySchema = z.object({
  at: z.number(),
  skill: z.string().max(60),
  risk: RiskSchema,
  decision: z.enum(['auto', 'approved', 'allowance', 'setting', 'denied', 'blocked']),
  origin: z.string().max(300).optional(),
  summary: z.string().max(300),
});
export type ActionLogEntry = z.infer<typeof ActionLogEntrySchema>;
