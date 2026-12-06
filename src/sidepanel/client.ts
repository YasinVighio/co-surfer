import { ResponseSchemas, type Request, type Response } from '@/shared/messages';

// Sends a typed request to the service worker and validates the reply at the boundary.
export async function send<T extends Request['type']>(req: Extract<Request, { type: T }>): Promise<Response<T>> {
  const raw: unknown = await chrome.runtime.sendMessage(req);
  if (typeof raw === 'object' && raw !== null && (raw as { ok?: unknown }).ok === false) {
    const error = (raw as { error?: unknown }).error;
    return { ok: false, error: typeof error === 'string' ? error.slice(0, 600) : 'Request failed.' };
  }
  const parsed = ResponseSchemas[req.type].safeParse(raw);
  if (!parsed.success) return { ok: false, error: 'Invalid response from worker.' };
  return parsed.data as Response<T>;
}
