import { z } from 'zod';

export const PROVIDER_IDS = ['github-copilot'] as const;
export const ProviderIdSchema = z.enum(PROVIDER_IDS);
export type ProviderId = z.infer<typeof ProviderIdSchema>;

// FR-SAF-06: banking, payments, password managers and similar. Entries match a host or any of its
// subdomains; entries containing `*` are host globs.
export const DEFAULT_DENYLIST = [
  'paypal.com',
  'venmo.com',
  'wise.com',
  'revolut.com',
  'stripe.com',
  'chase.com',
  'bankofamerica.com',
  'wellsfargo.com',
  'citi.com',
  'capitalone.com',
  'americanexpress.com',
  'coinbase.com',
  'binance.com',
  '1password.com',
  'lastpass.com',
  'bitwarden.com',
  'dashlane.com',
  'keepersecurity.com',
  '*banking*',
];

// FR-SET-01 and FR-SET-02 (Phase 1 subset).
export const SettingsSchema = z.object({
  provider: ProviderIdSchema,
  // Default model id; empty means "pick the first tool-capable model the account is offered".
  model: z.string().trim().max(100),
  // The user's GitHub token (OAuth `gho_` or fine-grained `github_pat_`), local storage only.
  apiKey: z.string().trim().max(500),
  authSource: z.enum(['', 'oauth', 'pat']),
  authUser: z.string().trim().max(100),
  // Client ID of the user's own GitHub OAuth app (device flow enabled). Public by design.
  clientId: z.string().trim().max(100),
  integrationId: z.string().trim().min(1).max(60),
  // Reported as Editor-Version. The service decides which models to list from the client identity
  // and version, so an unrecognised value yields only the oldest models.
  editorVersion: z.string().trim().min(1).max(60),
  // Sent as X-GitHub-Api-Version; newer API versions can list more models. Empty sends none.
  apiVersion: z.string().trim().max(20),
  includeActiveTab: z.boolean(),
  allowIncognito: z.boolean(),
  denylist: z.array(z.string().trim().min(1).max(200)).max(200),
  maxTabs: z.number().int().min(1).max(20),
  snapshotMaxChars: z.number().int().min(1000).max(50_000),
  maxAttachmentChars: z.number().int().min(10_000).max(5_000_000),
  // FR-AGT-06, FR-ASK-08, FR-COP-05, FR-AGT-10.
  maxSteps: z.number().int().min(1).max(200),
  maxConsecutiveFailures: z.number().int().min(1).max(10),
  maxTaskTokens: z.number().int().min(10_000).max(2_000_000),
  questionBudget: z.number().int().min(0).max(20),
  planAutoStart: z.boolean(),
  // Run changing actions (typing, clicking, submitting forms) without an approval card each time.
  allowAllActions: z.boolean(),
  // Also skip approval for irreversible actions (purchases, deletions). Only counts with allowAllActions.
  allowIrreversible: z.boolean(),
  // Browser DevTools access (console, network, real mouse input); needs the optional debugger permission.
  devTools: z.boolean(),
  sensitiveFieldSites: z.array(z.string().trim().min(1).max(200)).max(50),
});
export type Settings = z.infer<typeof SettingsSchema>;

export const DEFAULT_SETTINGS: Settings = {
  provider: 'github-copilot',
  model: '',
  apiKey: '',
  authSource: '',
  authUser: '',
  clientId: '',
  integrationId: 'copilot-developer-cli',
  editorVersion: 'copilot-developer-cli/1.0.0',
  apiVersion: '2025-05-01',
  includeActiveTab: true,
  allowIncognito: false,
  denylist: DEFAULT_DENYLIST,
  maxTabs: 5,
  snapshotMaxChars: 16_000,
  maxAttachmentChars: 2_000_000,
  maxSteps: 50,
  maxConsecutiveFailures: 3,
  maxTaskTokens: 500_000,
  questionBudget: 8,
  planAutoStart: false,
  allowAllActions: false,
  allowIrreversible: false,
  devTools: false,
  sensitiveFieldSites: [],
};

// The key never leaves the service worker; the panel only learns whether one is set.
export const PublicSettingsSchema = SettingsSchema.omit({ apiKey: true }).extend({
  apiKeySet: z.boolean(),
});
export type PublicSettings = z.infer<typeof PublicSettingsSchema>;

export const SettingsUpdateSchema = SettingsSchema.partial();
export type SettingsUpdate = z.infer<typeof SettingsUpdateSchema>;

export function toPublicSettings(s: Settings): PublicSettings {
  const { apiKey, ...rest } = s;
  return { ...rest, apiKeySet: apiKey.length > 0 };
}
