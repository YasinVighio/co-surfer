import { RequestSchema, type Request, type Response } from '@/shared/messages';
import { pickDefaultModel } from '@/shared/models';
import { toPublicSettings } from '@/shared/settings';
import { clearLog, getLog } from '@/storage/actionlog';
import { listAllowances, revokeAllowance } from '@/storage/allowances';
import { AttachmentError, addAttachment, clearAttachments, removeAttachment } from '@/storage/attachments';
import { clearHistory, loadHistory } from '@/storage/conversation';
import { appendDiag, clearDiag, getDiag } from '@/storage/diagnostics';
import { clearUsage, getUsage } from '@/storage/usage';
import { clearModels } from '@/storage/models';
import { loadSettings, updateSettings } from '@/storage/settings';
import { toDisplay } from './agent';
import { AuthError, fetchLogin, pollDeviceFlow, startDeviceFlow } from './auth';
import { fetchCopilotQuota } from './model/copilot';
import { createProvider, getModels, resolveModel } from './model';
import { ModelError } from './model/provider';
import { runner } from './runner';
import { contextView, tabs } from './services';

const SYSTEM_PROMPT = 'You are Co-Surfer, a concise browser assistant.';
const NOT_SIGNED_IN = 'You are not signed in. Open Settings and sign in with GitHub.';

// No in-memory state: everything is read from storage per request so worker restarts are harmless.
export async function handleRequest(req: Request): Promise<Response<Request['type']>> {
  switch (req.type) {
    case 'ping':
      return { ok: true, data: { pong: true, at: Date.now() } };
    case 'settings.get':
      return { ok: true, data: toPublicSettings(await loadSettings()) };
    case 'settings.set':
      return { ok: true, data: toPublicSettings(await updateSettings(req.update)) };

    // ---- Account and models ------------------------------------------------------------
    case 'auth.start': {
      if (req.clientId !== undefined) await updateSettings({ clientId: req.clientId });
      const flow = await startDeviceFlow((await loadSettings()).clientId);
      return { ok: true, data: flow };
    }
    case 'auth.poll': {
      const result = await pollDeviceFlow((await loadSettings()).clientId);
      if (result.status === 'success') {
        await updateSettings({ apiKey: result.token, authSource: 'oauth', authUser: result.user });
        await clearModels();
        await appendDiag({ what: 'sign-in', ok: true, detail: result.user ? `signed in as ${result.user}` : 'signed in' });
        return { ok: true, data: { status: 'success', user: result.user } };
      }
      if (result.status === 'error') await appendDiag({ what: 'sign-in', ok: false, detail: result.message });
      return { ok: true, data: result };
    }
    case 'auth.signout': {
      await updateSettings({ apiKey: '', authSource: '', authUser: '' });
      await clearModels();
      return { ok: true, data: toPublicSettings(await loadSettings()) };
    }
    case 'auth.useToken': {
      const before = await loadSettings();
      await updateSettings({ apiKey: req.token, authSource: 'pat', authUser: '' });
      try {
        await getModels(await loadSettings(), true);
      } catch (e) {
        // Keep the previous sign-in if the new token does not work.
        await updateSettings({ apiKey: before.apiKey, authSource: before.authSource, authUser: before.authUser });
        throw e;
      }
      await updateSettings({ authUser: await fetchLogin(req.token) });
      return { ok: true, data: toPublicSettings(await loadSettings()) };
    }
    case 'models.list': {
      const settings = await loadSettings();
      if (!settings.apiKey) throw new ModelError(NOT_SIGNED_IN);
      const list = await getModels(settings, req.refresh === true);
      return { ok: true, data: { ...list, defaultModel: pickDefaultModel(list.models, settings.model) } };
    }
    case 'model.test': {
      const settings = await loadSettings();
      if (!settings.apiKey) throw new ModelError(NOT_SIGNED_IN);
      const model = await resolveModel(settings);
      const result = await createProvider(settings).generate({ system: SYSTEM_PROMPT, messages: [{ role: 'user', content: req.prompt }] });
      return { ok: true, data: { text: `${model} replied: ${result.text.trim().slice(0, 200)}` } };
    }
    case 'diagnostics.get':
      return { ok: true, data: { entries: (await getDiag()).slice(-60).reverse() } };
    case 'diagnostics.clear':
      await clearDiag();
      return { ok: true, data: {} };
    case 'quota.get': {
      const settings = await loadSettings();
      if (!settings.apiKey) throw new ModelError(NOT_SIGNED_IN);
      const started = Date.now();
      try {
        const data = await fetchCopilotQuota(settings.apiKey);
        void appendDiag({ what: 'quota', ok: true, ms: Date.now() - started, detail: `${data.quotas.length} allowance(s)${data.plan ? `, plan ${data.plan}` : ''}` });
        return { ok: true, data };
      } catch (e) {
        void appendDiag({ what: 'quota', ok: false, ms: Date.now() - started, detail: e instanceof Error ? e.message.slice(0, 300) : 'failed' });
        throw e;
      }
    }
    case 'usage.get':
      return { ok: true, data: await getUsage() };
    case 'usage.clear':
      await clearUsage();
      return { ok: true, data: {} };

    // ---- Chat and context --------------------------------------------------------------
    case 'chat.get':
      return { ok: true, data: { messages: toDisplay(await loadHistory()) } };
    case 'chat.new':
      if (runner.running) return { ok: false, error: 'Stop the running task first.' };
      // Starting over deletes the task's attachments too (FR-FIL-10). Tab chips are kept.
      await runner.reset();
      await Promise.all([clearHistory(), clearAttachments()]);
      return { ok: true, data: await contextView() };
    case 'task.state':
      return { ok: true, data: await runner.getView() };
    case 'context.get':
      return { ok: true, data: await contextView() };
    case 'tabs.list':
      return { ok: true, data: { tabs: await tabs.listTabs() } };
    case 'context.addTabs': {
      const { notice } = await tabs.addTabs(req.tabIds);
      return { ok: true, data: await contextView(notice) };
    }
    case 'context.removeTab': {
      const chip = (await tabs.chips()).find((c) => c.tabId === req.tabId);
      // The auto-included active tab has no manual entry; removing its chip turns auto-include off.
      if (chip?.source === 'active') {
        await updateSettings({ includeActiveTab: false });
        return { ok: true, data: await contextView('Auto-include of the active tab is off. You can turn it back on in settings.') };
      }
      await tabs.removeTab(req.tabId);
      return { ok: true, data: await contextView() };
    }
    case 'tab.focus': {
      const tab = await chrome.tabs.update(req.tabId, { active: true });
      if (tab?.windowId !== undefined) await chrome.windows.update(tab.windowId, { focused: true });
      return { ok: true, data: {} };
    }
    case 'attachment.add': {
      await addAttachment(req.parsed, (await loadSettings()).maxAttachmentChars);
      return { ok: true, data: await contextView() };
    }
    case 'attachment.remove':
      await removeAttachment(req.id);
      return { ok: true, data: await contextView() };
    case 'attachment.clearAll':
      await clearAttachments();
      return { ok: true, data: await contextView() };
    case 'allowances.list':
      return { ok: true, data: { allowances: await listAllowances() } };
    case 'allowances.revoke':
      return { ok: true, data: { allowances: await revokeAllowance(req.id) } };
    case 'actionlog.get':
      return { ok: true, data: { entries: (await getLog()).slice(-100).reverse() } };
    case 'actionlog.clear':
      await clearLog();
      return { ok: true, data: {} };
  }
}

export async function handleRaw(raw: unknown): Promise<Response<Request['type']>> {
  const parsed = RequestSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: 'Invalid request.' };
  try {
    return await handleRequest(parsed.data);
  } catch (e) {
    // These messages are written for the user and never contain tokens or page content.
    if (e instanceof ModelError || e instanceof AttachmentError || e instanceof AuthError) {
      return { ok: false, error: e.message.slice(0, 500) };
    }
    await appendDiag({ what: parsed.data.type, ok: false, detail: e instanceof Error ? e.message.slice(0, 200) : 'unknown error' }).catch(() => undefined);
    return { ok: false, error: 'Something went wrong. Details are in Settings, Diagnostics.' };
  }
}
