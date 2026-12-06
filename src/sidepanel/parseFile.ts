import type { ParseResult } from '@/shared/attachments';

export function parseFile(file: File): Promise<ParseResult> {
  return new Promise((resolve) => {
    const worker = new Worker(new URL('../parsers/worker.ts', import.meta.url), { type: 'module' });
    const done = (r: ParseResult) => {
      worker.terminate();
      resolve(r);
    };
    worker.onmessage = (e: MessageEvent<ParseResult>) => done(e.data);
    worker.onerror = () => done({ ok: false, error: `"${file.name}" could not be read.` });
    worker.postMessage(file);
  });
}
