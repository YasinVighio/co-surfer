import type { WorkerPortMessage } from '@/shared/messages';
import { appendLog } from '@/storage/actionlog';
import { addAllowance, listAllowances } from '@/storage/allowances';
import { loadHistory, saveHistory } from '@/storage/conversation';
import { loadSettings } from '@/storage/settings';
import { loadTask, saveTask } from '@/storage/task';
import { TaskRunner } from './agent';
import { createProvider } from './model';
import { clearHighlights, describeContext, makeContext } from './services';

export interface PortLike {
  postMessage(msg: WorkerPortMessage): void;
}

// Every connected panel receives task events; the runner itself keeps no durable in-memory state.
export const ports = new Set<PortLike>();

function broadcast(msg: WorkerPortMessage): void {
  for (const p of ports) {
    try {
      p.postMessage(msg);
    } catch {
      ports.delete(p);
    }
  }
}

// FR-ASK-10: a pending question or approval shows on the toolbar icon, even with the panel closed.
function setBadge(text: string): void {
  void chrome.action?.setBadgeBackgroundColor?.({ color: '#d93025' });
  void chrome.action?.setBadgeText?.({ text });
}

export const runner = new TaskRunner({
  loadHistory,
  saveHistory,
  loadTask,
  saveTask,
  getSettings: loadSettings,
  createProvider,
  makeContext,
  describeContext,
  listAllowances: () => listAllowances(),
  addAllowance: (origin, skill) => addAllowance(origin, skill),
  log: appendLog,
  clearHighlights,
  emit: broadcast,
  setBadge,
  now: () => Date.now(),
  newId: () => crypto.randomUUID(),
});
