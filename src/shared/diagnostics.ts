import { z } from 'zod';

export const DiagnosticEntrySchema = z.object({
  at: z.number(),
  // What was attempted, for example "chat", "models", "sign-in".
  what: z.string().max(40),
  ok: z.boolean(),
  ms: z.number().optional(),
  // Short, content-free detail: status code, model id, or the service's error text. Never tokens,
  // prompts, or page content.
  detail: z.string().max(400),
});
export type DiagnosticEntry = z.infer<typeof DiagnosticEntrySchema>;
