import { z } from 'zod';
import { AttachmentMetaSchema, ParsedAttachmentSchema } from './attachments';
import { DiagnosticEntrySchema } from './diagnostics';
import { QuotaSummarySchema } from './quota';
import { UsageSummarySchema } from './usage';
import { ModelInfoSchema, RawModelSchema } from './models';
import { PublicSettingsSchema, SettingsUpdateSchema } from './settings';
import {
  ActionLogEntrySchema,
  AllowanceSchema,
  AnswerSchema,
  CardSchema,
  ChatModeSchema,
  TaskStatusSchema,
} from './tasks';

// ---- Shared view models -------------------------------------------------------------------

export const TabFlagSchema = z.enum(['navigated', 'closed', 'discarded', 'reloaded']);
export type TabFlag = z.infer<typeof TabFlagSchema>;

// A tab in the context bar (FR-COP-04, FR-TAB-02/03/10/12).
export const TabChipSchema = z.object({
  tabId: z.number().int(),
  title: z.string().max(300),
  url: z.string().max(2000),
  favicon: z.string().max(2000).optional(),
  active: z.boolean(),
  source: z.enum(['active', 'manual']),
  blocked: z.string().max(300).optional(),
  flags: z.array(TabFlagSchema),
  lastReadAt: z.number().optional(),
});
export type TabChip = z.infer<typeof TabChipSchema>;

// A tab in the picker (FR-TAB-01, FR-TAB-09).
export const TabListItemSchema = z.object({
  tabId: z.number().int(),
  title: z.string().max(300),
  url: z.string().max(2000),
  favicon: z.string().max(2000).optional(),
  active: z.boolean(),
  included: z.boolean(),
  blocked: z.string().max(300).optional(),
});
export type TabListItem = z.infer<typeof TabListItemSchema>;

export const ContextViewSchema = z.object({
  chips: z.array(TabChipSchema),
  attachments: z.array(AttachmentMetaSchema),
  notice: z.string().max(300).optional(),
});
export type ContextView = z.infer<typeof ContextViewSchema>;

export const StepStatusSchema = z.enum(['running', 'done', 'error']);
export type StepStatus = z.infer<typeof StepStatusSchema>;

export const DisplayMessageSchema = z.discriminatedUnion('role', [
  z.object({ role: z.literal('user'), text: z.string() }),
  z.object({ role: z.literal('assistant'), text: z.string() }),
  // FR-COP-06: one timeline entry per skill call, with a short result.
  z.object({
    role: z.literal('step'),
    callId: z.string(),
    name: z.string(),
    status: StepStatusSchema,
    summary: z.string().max(300).optional(),
  }),
]);
export type DisplayMessage = z.infer<typeof DisplayMessageSchema>;

export const TaskStateViewSchema = z.object({
  status: TaskStatusSchema,
  mode: ChatModeSchema,
  pending: CardSchema.optional(),
});
export type TaskStateView = z.infer<typeof TaskStateViewSchema>;

// ---- Panel -> service worker requests -----------------------------------------------------

export const RequestSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ping') }),
  z.object({ type: z.literal('settings.get') }),
  z.object({ type: z.literal('settings.set'), update: SettingsUpdateSchema }),
  z.object({ type: z.literal('model.test'), prompt: z.string().trim().min(1).max(2000) }),
  z.object({ type: z.literal('chat.get') }),
  z.object({ type: z.literal('chat.new') }),
  z.object({ type: z.literal('task.state') }),
  z.object({ type: z.literal('context.get') }),
  z.object({ type: z.literal('tabs.list') }),
  z.object({ type: z.literal('context.addTabs'), tabIds: z.array(z.number().int()).min(1).max(50) }),
  z.object({ type: z.literal('context.removeTab'), tabId: z.number().int() }),
  z.object({ type: z.literal('tab.focus'), tabId: z.number().int() }),
  z.object({ type: z.literal('attachment.add'), parsed: ParsedAttachmentSchema }),
  z.object({ type: z.literal('attachment.remove'), id: z.string().max(64) }),
  z.object({ type: z.literal('attachment.clearAll') }),
  z.object({ type: z.literal('allowances.list') }),
  z.object({ type: z.literal('allowances.revoke'), id: z.string().max(64) }),
  z.object({ type: z.literal('actionlog.get') }),
  z.object({ type: z.literal('actionlog.clear') }),
  z.object({ type: z.literal('auth.start'), clientId: z.string().trim().max(100).optional() }),
  z.object({ type: z.literal('auth.poll') }),
  z.object({ type: z.literal('auth.signout') }),
  z.object({ type: z.literal('auth.useToken'), token: z.string().trim().min(10).max(500) }),
  z.object({ type: z.literal('models.list'), refresh: z.boolean().optional() }),
  z.object({ type: z.literal('diagnostics.get') }),
  z.object({ type: z.literal('diagnostics.clear') }),
  z.object({ type: z.literal('quota.get') }),
  z.object({ type: z.literal('usage.get') }),
  z.object({ type: z.literal('usage.clear') }),
]);
export type Request = z.infer<typeof RequestSchema>;

const Ok = <T extends z.ZodType>(data: T) => z.object({ ok: z.literal(true), data });

export const ErrorResponseSchema = z.object({
  ok: z.literal(false),
  error: z.string().max(600),
});

export const AuthPollSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('pending') }),
  z.object({ status: z.literal('slow_down'), interval: z.number() }),
  z.object({ status: z.literal('success'), user: z.string() }),
  z.object({ status: z.literal('expired') }),
  z.object({ status: z.literal('denied') }),
  z.object({ status: z.literal('error'), message: z.string().max(300) }),
]);
export type AuthPoll = z.infer<typeof AuthPollSchema>;

export const ResponseSchemas = {
  ping: Ok(z.object({ pong: z.literal(true), at: z.number() })),
  'settings.get': Ok(PublicSettingsSchema),
  'settings.set': Ok(PublicSettingsSchema),
  'model.test': Ok(z.object({ text: z.string() })),
  'chat.get': Ok(z.object({ messages: z.array(DisplayMessageSchema) })),
  'chat.new': Ok(ContextViewSchema),
  'task.state': Ok(TaskStateViewSchema),
  'context.get': Ok(ContextViewSchema),
  'tabs.list': Ok(z.object({ tabs: z.array(TabListItemSchema) })),
  'context.addTabs': Ok(ContextViewSchema),
  'context.removeTab': Ok(ContextViewSchema),
  'tab.focus': Ok(z.object({})),
  'attachment.add': Ok(ContextViewSchema),
  'attachment.remove': Ok(ContextViewSchema),
  'attachment.clearAll': Ok(ContextViewSchema),
  'allowances.list': Ok(z.object({ allowances: z.array(AllowanceSchema) })),
  'allowances.revoke': Ok(z.object({ allowances: z.array(AllowanceSchema) })),
  'actionlog.get': Ok(z.object({ entries: z.array(ActionLogEntrySchema) })),
  'actionlog.clear': Ok(z.object({})),
  'auth.start': Ok(z.object({ userCode: z.string(), verificationUri: z.string(), interval: z.number(), expiresIn: z.number() })),
  'auth.poll': Ok(AuthPollSchema),
  'auth.signout': Ok(PublicSettingsSchema),
  'auth.useToken': Ok(PublicSettingsSchema),
  'models.list': Ok(z.object({ models: z.array(ModelInfoSchema), fetchedAt: z.number(), source: z.string().optional(), all: z.array(RawModelSchema).optional(), defaultModel: z.string() })),
  'diagnostics.get': Ok(z.object({ entries: z.array(DiagnosticEntrySchema) })),
  'diagnostics.clear': Ok(z.object({})),
  'quota.get': Ok(QuotaSummarySchema),
  'usage.get': Ok(UsageSummarySchema),
  'usage.clear': Ok(z.object({})),
} as const satisfies Record<Request['type'], z.ZodType>;

export type ResponseData<T extends Request['type']> = z.infer<(typeof ResponseSchemas)[T]>['data'];
export type Response<T extends Request['type']> =
  | { ok: true; data: ResponseData<T> }
  | z.infer<typeof ErrorResponseSchema>;

// ---- Streamed task events over a long-lived port ------------------------------------------

export const CHAT_PORT = 'chat';

export const PanelPortMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('chat.send'), text: z.string().trim().min(1).max(8000), mode: ChatModeSchema, model: z.string().max(100).optional() }),
  z.object({ type: z.literal('chat.stop') }),
  z.object({ type: z.literal('task.answer'), cardId: z.string().max(64), answer: AnswerSchema }),
  z.object({ type: z.literal('task.resume') }),
]);
export type PanelPortMessage = z.infer<typeof PanelPortMessageSchema>;

export const WorkerPortMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('chat.delta'), text: z.string() }),
  z.object({
    type: z.literal('chat.step'),
    callId: z.string(),
    name: z.string(),
    status: StepStatusSchema,
    summary: z.string().max(300).optional(),
  }),
  z.object({ type: z.literal('chat.done') }),
  z.object({ type: z.literal('chat.error'), error: z.string().max(600) }),
  z.object({ type: z.literal('task.question'), card: CardSchema }),
  z.object({ type: z.literal('task.status'), status: TaskStatusSchema }),
]);
export type WorkerPortMessage = z.infer<typeof WorkerPortMessageSchema>;

// One-way broadcast so chips update within 2 s of a tab change (FR-TAB-12).
export const ContextUpdatedSchema = z.object({ type: z.literal('context.updated') });

// ---- Service worker -> content script -----------------------------------------------------

const ElementId = z.string().min(1).max(20);

export const ContentRequestSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('content.snapshot'),
    maxTextChars: z.number().int().min(500).max(50_000),
    maxElements: z.number().int().min(10).max(300),
  }),
  z.object({ type: z.literal('content.selection') }),
  z.object({ type: z.literal('content.extract') }),
  // Resolve the target, scroll it into view, highlight it, and report facts. Changes nothing.
  z.object({
    type: z.literal('content.prepare'),
    action: z.enum(['click', 'type', 'select', 'submit', 'attach', 'hover']),
    elementId: ElementId.optional(),
    formId: ElementId.optional(),
    label: z.string().max(300).optional(),
  }),
  z.object({
    type: z.literal('content.execute'),
    action: z.enum(['click', 'type', 'select', 'submit', 'attach', 'hover']),
    elementId: ElementId.optional(),
    formId: ElementId.optional(),
    text: z.string().max(5000).optional(),
    option: z.string().max(300).optional(),
    file: z.object({ name: z.string().max(200), mime: z.string().max(100), content: z.string().max(5_000_000) }).optional(),
  }),
  z.object({ type: z.literal('content.clear') }),
  // Searches the live DOM source (hidden nodes, attributes, scripts, shadow roots, same-origin
  // iframes) for controls the visible snapshot missed.
  z.object({ type: z.literal('content.search'), query: z.string().min(1).max(200), max: z.number().int().min(1).max(30).optional() }),
  // DevTools-style facts about one element: markup, styles, what covers it, what opens it.
  z.object({ type: z.literal('content.inspect'), elementId: ElementId }),
  // Screen position of an element's centre, for real mouse input through the debugger.
  z.object({ type: z.literal('content.locate'), elementId: ElementId }),
  z.object({
    type: z.literal('content.scroll'),
    direction: z.enum(['up', 'down', 'top', 'bottom']).optional(),
    elementId: ElementId.optional(),
  }),
  z.object({
    type: z.literal('content.wait'),
    text: z.string().max(200).optional(),
    ms: z.number().int().min(0).max(10_000).optional(),
  }),
]);
export type ContentRequest = z.infer<typeof ContentRequestSchema>;

// What `content.prepare` reports; risk is classified by the worker from these facts.
export const PrepareFactsSchema = z.object({
  tag: z.string().max(20),
  role: z.string().max(40),
  type: z.string().max(40).optional(),
  label: z.string().max(200),
  // The item or card the control belongs to, so the user can see which one will be affected.
  context: z.string().max(160).optional(),
  inForm: z.boolean(),
  formMethod: z.string().max(10).optional(),
  formHasPassword: z.boolean().optional(),
  toggles: z.boolean().optional(),
  sensitive: z.boolean(),
  disabled: z.boolean(),
  accept: z.string().max(200).optional(),
  options: z.array(z.string().max(200)).max(100).optional(),
  pageOrigin: z.string().max(300),
});
export type PrepareFacts = z.infer<typeof PrepareFactsSchema>;
