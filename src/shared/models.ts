import { z } from 'zod';

// A chat model offered by the signed-in account (loaded from GitHub, never hard-coded).
export const ModelInfoSchema = z.object({
  id: z.string().max(100),
  name: z.string().max(100),
  vendor: z.string().max(60).optional(),
  // Agent mode needs tool calling; models without it can still be used in Ask mode.
  tools: z.boolean(),
  preview: z.boolean().optional(),
  // Why this model may not work for the account, when GitHub says so (for example not enabled yet).
  note: z.string().max(160).optional(),
});
export type ModelInfo = z.infer<typeof ModelInfoSchema>;

// One row of exactly what GitHub returned, so the real model IDs are always visible.
export const RawModelSchema = z.object({
  id: z.string().max(100),
  name: z.string().max(100).optional(),
  vendor: z.string().max(60).optional(),
  type: z.string().max(40).optional(),
  picker: z.boolean().optional(),
  policy: z.string().max(40).optional(),
});
export type RawModel = z.infer<typeof RawModelSchema>;

export const ModelListSchema = z.object({
  models: z.array(ModelInfoSchema),
  fetchedAt: z.number(),
  // The API host the list came from, shown so it is clear where the models were loaded.
  source: z.string().max(100).optional(),
  all: z.array(RawModelSchema).max(300).optional(),
  // The client identity the list was loaded with; a different identity means a different list.
  identity: z.string().max(200).optional(),
});
export type ModelList = z.infer<typeof ModelListSchema>;

// The model to use when the user has not picked one: their saved default if it is still offered,
// otherwise the first usable tool-capable model in the order GitHub returned. Nothing is hard-coded.
export function pickDefaultModel(models: ModelInfo[], preferred: string): string {
  if (models.some((m) => m.id === preferred)) return preferred;
  const usable = models.filter((m) => !m.note);
  return (usable.find((m) => m.tools) ?? usable[0] ?? models.find((m) => m.tools) ?? models[0])?.id ?? '';
}
