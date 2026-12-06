import { z } from 'zod';

// Token counts per model call. `estimated` means the service did not report usage and the count is
// a rough characters-divided-by-four figure.
export const UsageCallSchema = z.object({
  at: z.number(),
  model: z.string().max(100),
  prompt: z.number().int().min(0),
  completion: z.number().int().min(0),
  estimated: z.boolean(),
});
export type UsageCall = z.infer<typeof UsageCallSchema>;

const Totals = { calls: z.number().int(), prompt: z.number().int(), completion: z.number().int() };

export const UsageSummarySchema = z.object({
  since: z.number(),
  // The last 14 days, oldest first, zero-filled.
  days: z.array(z.object({ date: z.string(), ...Totals })),
  byModel: z.array(z.object({ model: z.string(), ...Totals })),
  recent: z.array(UsageCallSchema),
  estimatedCalls: z.number().int(),
});
export type UsageSummary = z.infer<typeof UsageSummarySchema>;
