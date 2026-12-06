import type { z } from 'zod';
import type { TabService } from '@/background/context/tabs';
import type { AttachmentMeta, Chunk } from '@/shared/attachments';
import type { DataKind } from '@/shared/delimit';
import type { Settings } from '@/shared/settings';
import type { Answer, Mode, PlanStep, Question, Risk } from '@/shared/tasks';

export type { Mode, Risk };

// Skills that need the user (ask_user, present_plan) return this instead of a result; the runner
// persists it, shows the card, and later calls the skill's `resume` with the answer.
export interface Suspend {
  suspend: { kind: 'ask'; questions: Question[] } | { kind: 'plan'; steps: PlanStep[] };
}

// `source` labels the data block the agent wraps around `text`; all skill output is untrusted.
// `summary` is the short result shown in the step timeline (FR-COP-06); `origin` records which web
// origin the content came from, for the cross-origin chain rule (FR-SAF-05).
export type SkillResult =
  | { ok: true; text: string; kind: DataKind; source: string; summary?: string; origin?: string }
  | { ok: false; error: string };

export interface AttachmentService {
  list(): Promise<AttachmentMeta[]>;
  get(id: string): Promise<AttachmentMeta | null>;
  chunks(id: string): Promise<Chunk[]>;
}

export interface SkillContext {
  tabs: TabService;
  attachments: AttachmentService;
  settings: Settings;
  // Everything the user has typed in this conversation; used to tell user-named destinations apart.
  userText: string;
  task: { questionsAsked: number };
}

// What the user sees before an action runs (FR-COP-07, FR-ASK-12) and the dynamic risk of this
// specific call. `action` must never contain typed values; those go in `values`.
export interface Preview {
  risk: Risk;
  action: string;
  target?: string;
  values?: string;
  origin: string;
  editable?: { field: string; label: string; value: string };
  // Approval is required every time, never covered by an allowance (for example file uploads).
  alwaysApprove?: boolean;
}

export function originOfUrl(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return '';
  }
}

// Every skill file exports: schema, risk, modes, description, handler (SKILLS.md), plus optional
// `preview` for actions and `resume` for skills that suspend. The name is the registry key, which
// matches the file name.
export interface SkillModule {
  schema: z.ZodType;
  risk: Risk;
  modes: Mode[];
  description: string;
  // Arguments have already been validated against `schema` by the gate.
  /* eslint-disable @typescript-eslint/no-explicit-any */
  handler: (args: any, ctx: SkillContext) => Promise<SkillResult | Suspend>;
  preview?: (args: any, ctx: SkillContext) => Promise<Preview>;
  resume?: (answer: Answer, args: any, ctx: SkillContext) => SkillResult;
  /* eslint-enable @typescript-eslint/no-explicit-any */
}

export const fail = (error: string): SkillResult => ({ ok: false, error });
export const isSuspend = (r: SkillResult | Suspend): r is Suspend => 'suspend' in r;
