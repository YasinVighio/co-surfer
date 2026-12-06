import { PanelPortMessageSchema, type WorkerPortMessage } from '@/shared/messages';
import { ports, runner } from './runner';

interface PanelPort {
  postMessage(msg: WorkerPortMessage): void;
  onMessage: { addListener(cb: (msg: unknown) => void): void };
  onDisconnect: { addListener(cb: () => void): void };
}

// Connects a panel to the task runner. Closing the panel pauses a running task (nothing keeps
// acting unobserved) but a pending question stays pending, with a badge, until answered.
export function handleChatPort(port: PanelPort): void {
  ports.add(port);
  port.onDisconnect.addListener(() => {
    ports.delete(port);
    if (ports.size === 0) runner.interrupt();
  });

  port.onMessage.addListener(async (raw) => {
    const msg = PanelPortMessageSchema.safeParse(raw);
    if (!msg.success) return port.postMessage({ type: 'chat.error', error: 'Invalid request.' });
    switch (msg.data.type) {
      case 'chat.send':
        return runner.start(msg.data.text, msg.data.mode, msg.data.model);
      case 'chat.stop':
        return runner.stop();
      case 'task.answer':
        return runner.answer(msg.data.cardId, msg.data.answer);
      case 'task.resume':
        return runner.resume();
    }
  });
}
