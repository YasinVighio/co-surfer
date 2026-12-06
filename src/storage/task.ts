import type { ToolCall } from '@/background/model/provider';
import type { Card, Risk, TaskStatus } from '@/shared/tasks';
import type { Mode } from '@/shared/tasks';

export interface PendingState {
  card: Card;
  call: ToolCall;
  // For approvals: what the user was shown, so the gate can refuse if the action got riskier.
  risk?: Risk;
  origin?: string;
}

// Persisted after every step so a service worker restart can resume the task (FR-AGT-07, NFR-04).
export interface TaskState {
  status: TaskStatus;
  mode: 'ask' | 'agent';
  turnStart: number;
  steps: number;
  failures: number;
  questionsAsked: number;
  tokens: number;
  readOrigins: string[];
  // The model chosen for this task; empty means the user's default.
  model?: string;
  pending?: PendingState;
}

export const IDLE_STATE: TaskState = {
  status: 'idle',
  mode: 'ask',
  turnStart: 0,
  steps: 0,
  failures: 0,
  questionsAsked: 0,
  tokens: 0,
  readOrigins: [],
};

const KEY = 'task';

export async function loadTask(): Promise<TaskState> {
  const stored = (await chrome.storage.local.get(KEY))[KEY] as TaskState | undefined;
  return stored ? { ...IDLE_STATE, ...stored } : { ...IDLE_STATE };
}

export async function saveTask(state: TaskState): Promise<void> {
  await chrome.storage.local.set({ [KEY]: state });
}

export type { Mode };
