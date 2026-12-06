import { parseTextContent, type ParseResult } from '@/shared/attachments';

// Parses attachments off the UI thread (CLAUDE.md architecture rules, FR-FIL-04).
self.onmessage = async (e: MessageEvent<File>) => {
  const file = e.data;
  let result: ParseResult;
  try {
    result = parseTextContent(file.name, file.size, await file.arrayBuffer());
  } catch {
    result = { ok: false, error: `"${file.name}" could not be read.` };
  }
  self.postMessage(result);
};
