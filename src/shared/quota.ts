import { z } from 'zod';

// The account-wide Copilot allowance as GitHub reports it (premium requests, chat, completions).
export const QuotaSchema = z.object({
  id: z.string().max(40),
  label: z.string().max(60),
  unlimited: z.boolean(),
  entitlement: z.number().optional(),
  remaining: z.number().optional(),
  used: z.number().optional(),
  // 0 to 100, share of the allowance already used.
  percentUsed: z.number().optional(),
  overage: z.number().optional(),
});
export type Quota = z.infer<typeof QuotaSchema>;

export const QuotaSummarySchema = z.object({
  plan: z.string().max(60).optional(),
  resetDate: z.string().max(40).optional(),
  quotas: z.array(QuotaSchema).max(10),
  fetchedAt: z.number(),
});
export type QuotaSummary = z.infer<typeof QuotaSummarySchema>;
