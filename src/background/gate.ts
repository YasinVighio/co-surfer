import { SkillError } from '@/background/context/tabs';
import { RISK_ORDER, maxRisk } from '@/shared/risk';
import type { Allowance, Approval, Mode, Risk } from '@/shared/tasks';
import { SKILLS } from '@/skills';
import type { Preview, SkillContext, SkillModule } from '@/skills/types';

// Risk levels each mode may run (SKILLS.md: Mode availability). Ask and Explore are read-only.
const ALLOWED_RISK: Record<Mode, Risk[]> = {
  ask: ['read'],
  explore: ['read'],
  agent: ['read', 'write', 'irreversible'],
};

export interface GateInput {
  name: string;
  rawArgs: string;
  mode: Mode;
  ctx: SkillContext;
  // Web origins whose content was read earlier in this task (FR-SAF-05).
  readOrigins: string[];
  allowances: Allowance[];
  now: number;
  // Set when the user already approved this exact call; the gate re-checks it did not get riskier.
  approved?: { risk: Risk; edited?: string };
}

export type GateDecision =
  | { action: 'run'; skill: SkillModule; args: unknown; risk: Risk; origin?: string; via: 'auto' | 'approved' | 'allowance' | 'setting' }
  | { action: 'approve'; skill: SkillModule; args: unknown; approval: Approval }
  | { action: 'deny'; error: string; risk?: Risk; origin?: string };

function parseArgs(skill: SkillModule, rawArgs: string): { ok: true; args: unknown } | { ok: false; error: string } {
  let json: unknown;
  try {
    json = rawArgs.trim() ? JSON.parse(rawArgs) : {};
  } catch {
    return { ok: false, error: 'Arguments must be valid JSON.' };
  }
  const parsed = skill.schema.safeParse(json);
  if (parsed.success) return { ok: true, args: parsed.data };
  const issue = parsed.error.issues[0];
  return { ok: false, error: `Invalid arguments${issue ? `: ${issue.path.join('.') || 'input'} ${issue.message}` : '.'}`.slice(0, 200) };
}

// The single choke point (FR-SAF-01..03, FR-SAF-05): unknown skills, mode, argument validation, the
// dynamic risk of this exact call, cross-origin chains, allowances, and approval.
export async function evaluate(input: GateInput): Promise<GateDecision> {
  const { name, mode, ctx } = input;
  const skill = Object.hasOwn(SKILLS, name) ? SKILLS[name] : undefined;
  if (!skill) return { action: 'deny', error: 'Unknown tool.' };
  if (!skill.modes.includes(mode)) return { action: 'deny', error: `This tool is not available in ${mode} mode.` };

  const parsed = parseArgs(skill, input.rawArgs);
  if (!parsed.ok) return { action: 'deny', error: parsed.error };
  let args = parsed.args;

  let preview: Preview | undefined;
  try {
    preview = await skill.preview?.(args, ctx);
  } catch (e) {
    return { action: 'deny', error: e instanceof SkillError ? e.message : 'Could not prepare that action.' };
  }
  const risk = maxRisk(skill.risk, preview?.risk ?? 'read');
  const origin = preview?.origin;

  if (!ALLOWED_RISK[mode].includes(risk)) {
    return { action: 'deny', risk, ...(origin ? { origin } : {}), error: `This action changes things, which is not allowed in ${mode} mode. Ask the user to switch to Agent mode.` };
  }
  if (risk === 'read') return { action: 'run', skill, args, risk, ...(origin ? { origin } : {}), via: 'auto' };

  if (input.approved) {
    if (RISK_ORDER[risk] > RISK_ORDER[input.approved.risk]) {
      return { action: 'deny', risk, error: 'The action changed after it was shown to the user. Read the page again and retry.' };
    }
    if (input.approved.edited !== undefined && preview?.editable) {
      const edited = { ...(args as object), [preview.editable.field]: input.approved.edited };
      const re = skill.schema.safeParse(edited);
      if (!re.success) return { action: 'deny', risk, error: 'The edited value is not valid.' };
      args = re.data;
    }
    return { action: 'run', skill, args, risk, ...(origin ? { origin } : {}), via: 'approved' };
  }

  // "Allow all actions" is the user's own standing approval. Irreversible actions need their own switch.
  const s = ctx.settings;
  if (s.allowAllActions && (risk === 'write' || (risk === 'irreversible' && s.allowIrreversible))) {
    return { action: 'run', skill, args, risk, ...(origin ? { origin } : {}), via: 'setting' };
  }

  // Content read from one site must not silently drive an action on another (FR-SAF-05).
  const crossOrigin = !!origin && input.readOrigins.some((o) => o !== origin);
  const allowed =
    risk === 'write' &&
    !crossOrigin &&
    !preview?.alwaysApprove &&
    input.allowances.some((a) => a.skill === name && a.origin === origin && a.expiresAt > input.now);
  if (allowed) return { action: 'run', skill, args, risk, ...(origin ? { origin } : {}), via: 'allowance' };

  return {
    action: 'approve',
    skill,
    args,
    approval: {
      risk,
      action: preview?.action ?? name,
      ...(preview?.target ? { target: preview.target } : {}),
      ...(preview?.values ? { values: preview.values } : {}),
      origin: origin ?? '',
      ...(crossOrigin ? { warning: 'This action was influenced by content read from a different site.' } : {}),
      ...(preview?.editable ? { editable: { label: preview.editable.label, value: preview.editable.value } } : {}),
      canAllow: risk === 'write' && !crossOrigin && !preview?.alwaysApprove,
    },
  };
}
