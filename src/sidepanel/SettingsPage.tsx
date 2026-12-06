import { useEffect, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { DiagnosticEntry } from '@/shared/diagnostics';
import type { PublicSettings, SettingsUpdate } from '@/shared/settings';
import type { ActionLogEntry, Allowance } from '@/shared/tasks';
import { AccountSection } from './AccountSection';
import { Banner, type Notice } from './Banner';
import type { ModelsState } from './useModels';
import type { RawModel } from '@/shared/models';
import { send } from './client';
import { BackIcon, CheckIcon, CopyIcon, RefreshIcon } from './icons';

const lines = (s: string) => s.split('\n').map((l) => l.trim()).filter(Boolean);

function Group({ title, footer, children }: { title?: string; footer?: ComponentChildren; children: ComponentChildren }) {
  return (
    <>
      {title && <h2 class="group-title">{title}</h2>}
      <div class="group">{children}</div>
      {footer && <p class="foot">{footer}</p>}
    </>
  );
}

function Toggle(props: { title: string; sub?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label class="item">
      <span class="it-main">
        <span class="it-title">{props.title}</span>
        {props.sub && <span class="it-sub">{props.sub}</span>}
      </span>
      <span class="switch">
        <input type="checkbox" checked={props.checked} onChange={(e) => props.onChange(e.currentTarget.checked)} />
        <i />
      </span>
    </label>
  );
}

function NumberItem(props: { title: string; sub?: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  const [v, setV] = useState(String(props.value));
  useEffect(() => setV(String(props.value)), [props.value]);
  return (
    <label class="item">
      <span class="it-main">
        <span class="it-title">{props.title}</span>
        {props.sub && <span class="it-sub">{props.sub}</span>}
      </span>
      <input
        type="number"
        min={props.min}
        max={props.max}
        value={v}
        onInput={(e) => setV(e.currentTarget.value)}
        onBlur={() => {
          const n = Math.min(props.max, Math.max(props.min, Math.round(Number(v) || props.min)));
          setV(String(n));
          if (n !== props.value) props.onChange(n);
        }}
      />
    </label>
  );
}

function ListEditor(props: { title: string; sub: string; value: string[]; rows: number; onSave: (v: string[]) => void }) {
  const [text, setText] = useState(props.value.join('\n'));
  useEffect(() => setText(props.value.join('\n')), [props.value.join('\n')]);
  return (
    <label class="item-col field">
      <span class="it-title">{props.title}</span>
      <span class="it-sub">{props.sub}</span>
      <textarea rows={props.rows} value={text} onInput={(e) => setText(e.currentTarget.value)} onBlur={() => lines(text).join('\n') !== props.value.join('\n') && props.onSave(lines(text))} />
    </label>
  );
}

function Allowances() {
  const [items, setItems] = useState<Allowance[]>([]);
  const load = () => send({ type: 'allowances.list' }).then((r) => r.ok && setItems(r.data.allowances));
  useEffect(() => void load(), []);
  return (
    <Group title="Allowances" footer="Granted when you approve a change. They expire after 15 minutes and never cover irreversible actions or uploads.">
      {items.length === 0 && <div class="item"><span class="muted">None right now.</span></div>}
      {items.map((a) => (
        <div class="item" key={a.id}>
          <div class="it-main">
            <span class="it-title">{a.skill}</span>
            <span class="it-sub">{a.origin} until {new Date(a.expiresAt).toLocaleTimeString()}</span>
          </div>
          <button type="button" class="btn btn-danger" onClick={() => void send({ type: 'allowances.revoke', id: a.id }).then((r) => r.ok && setItems(r.data.allowances))}>Revoke</button>
        </div>
      ))}
    </Group>
  );
}

function CopyButton({ text }: { text: () => string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      class="btn"
      onClick={() =>
        void navigator.clipboard.writeText(text()).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        })
      }
    >
      {done ? <CheckIcon size={14} /> : <CopyIcon size={14} />} {done ? 'Copied' : 'Copy'}
    </button>
  );
}

const stamp = (at: number) => new Date(at).toISOString().replace('T', ' ').slice(0, 19);

function ActionLog() {
  const [entries, setEntries] = useState<ActionLogEntry[]>([]);
  const load = () => send({ type: 'actionlog.get' }).then((r) => r.ok && setEntries(r.data.entries));
  useEffect(() => void load(), []);
  const asText = () => entries.map((e) => `${stamp(e.at)} [${e.risk}] ${e.decision}: ${e.summary}${e.origin ? ` (${e.origin})` : ''} <${e.skill}>`).join('\n');
  return (
    <Group title="Action log" footer="What Co-Surfer did and what you decided. Stored on this device; typed values are never recorded.">
      <ul class="plain log">
        {entries.map((e, i) => (
          <li key={i}>
            <span class="muted">{new Date(e.at).toLocaleTimeString()}</span> <span class={`risk risk-${e.risk}`}>{e.risk}</span> {e.decision}: {e.summary}
            {e.origin && <span class="muted"> ({e.origin})</span>}
          </li>
        ))}
        {entries.length === 0 && <li class="muted">Nothing yet.</li>}
      </ul>
      <div class="item">
        <CopyButton text={asText} />
        <button type="button" class="btn" onClick={() => void load()}>Refresh</button>
        <button type="button" class="btn btn-danger" onClick={() => void send({ type: 'actionlog.clear' }).then(() => setEntries([]))}>Clear</button>
      </div>
    </Group>
  );
}

function Diagnostics() {
  const [entries, setEntries] = useState<DiagnosticEntry[]>([]);
  const load = () => send({ type: 'diagnostics.get' }).then((r) => r.ok && setEntries(r.data.entries));
  useEffect(() => void load(), []);
  const asText = () => entries.map((e) => `${stamp(e.at)} ${e.ok ? 'ok' : 'FAILED'} ${e.what}: ${e.detail}${e.ms !== undefined ? ` (${e.ms} ms)` : ''}`).join('\n');
  return (
    <Group title="Diagnostics" footer="Recent model and sign-in requests: status and timing only. No tokens, prompts, or page content.">
      <ul class="plain log">
        {entries.map((e, i) => (
          <li key={i}>
            <span class="muted">{new Date(e.at).toLocaleTimeString()}</span> <span class={`risk ${e.ok ? '' : 'risk-irreversible'}`}>{e.ok ? 'ok' : 'failed'}</span> {e.what}: {e.detail}
            {e.ms !== undefined && <span class="muted"> {e.ms} ms</span>}
          </li>
        ))}
        {entries.length === 0 && <li class="muted">Nothing yet.</li>}
      </ul>
      <div class="item">
        <CopyButton text={asText} />
        <button type="button" class="btn" onClick={() => void load()}>Refresh</button>
        <button type="button" class="btn btn-danger" onClick={() => void send({ type: 'diagnostics.clear' }).then(() => setEntries([]))}>Clear</button>
      </div>
    </Group>
  );
}

function AllModels({ models }: { models: ModelsState }) {
  const rows = models.all ?? [];
  const line = (m: RawModel) => [m.id, m.vendor, m.type, m.picker === undefined ? '' : `picker:${m.picker}`, m.policy ? `policy:${m.policy}` : ''].filter(Boolean).join(' · ');
  return (
    <details class="group">
      <summary class="item">
        <div class="it-main">
          <span class="it-title">Everything GitHub returned</span>
          <span class="it-sub">{rows.length ? `${rows.length} entries with their exact IDs` : 'Sign in and refresh to see the list'}</span>
        </div>
      </summary>
      <ul class="plain log">
        {rows.map((m) => (
          <li key={m.id}>{line(m)}</li>
        ))}
        {rows.length === 0 && <li class="muted">Nothing loaded yet.</li>}
      </ul>
      <div class="item">
        <CopyButton text={() => rows.map(line).join('\n')} />
      </div>
    </details>
  );
}

export function SettingsPage(props: {
  settings: PublicSettings | null;
  models: ModelsState & { load: (refresh?: boolean) => Promise<void> };
  onSettings: (s: PublicSettings) => void;
  onClose?: () => void;
}) {
  const { settings, models } = props;
  const [notice, setNotice] = useState<Notice | null>(null);
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<{ ok: boolean; text: string } | null>(null);

  async function update(u: SettingsUpdate) {
    const r = await send({ type: 'settings.set', update: u });
    if (r.ok) props.onSettings(r.data);
    else setNotice({ kind: 'error', text: `Could not save: ${r.error}` });
  }

  async function runTest() {
    setTesting(true);
    setTest(null);
    const r = await send({ type: 'model.test', prompt: 'Reply with the single word: ready' });
    setTesting(false);
    setTest(r.ok ? { ok: true, text: r.data.text } : { ok: false, text: r.error });
    void models.load(true);
  }

  return (
    <div class={`page${props.onClose ? '' : ' standalone'}`} role="region" aria-label="Settings">
      <div class="page-head">
        {props.onClose ? (
          <button type="button" class="back" onClick={props.onClose} aria-label="Back to chat">
            <BackIcon size={20} /> Chat
          </button>
        ) : (
          <button type="button" class="back" aria-label="Close settings" onClick={() => void chrome.tabs.getCurrent().then((t) => (t?.id !== undefined ? chrome.tabs.remove(t.id) : window.close()))}>
            Close
          </button>
        )}
        <h1>Settings</h1>
      </div>
      <div class="page-body">
        {notice && <Banner notice={notice} onDismiss={() => setNotice(null)} />}
        {!settings ? (
          <div class="group"><div class="item"><div class="skeleton" style="width:100%" /></div></div>
        ) : (
          <>
            <Group title="Account">
              <AccountSection settings={settings} onSettings={props.onSettings} onChanged={() => void models.load(true)} />
            </Group>

            <Group title="Models" footer="Models come from your GitHub Copilot account. Auto picks a capable one. You can still switch per message from the chat.">
              <label class="item">
                <span class="it-main">
                  <span class="it-title">Default model</span>
                  <span class="it-sub">
                    {models.loading
                      ? 'Loading from GitHub…'
                      : settings.apiKeySet
                        ? `${models.models.length} loaded from GitHub${models.source ? ` (${models.source})` : ''}${models.fetchedAt ? ` at ${new Date(models.fetchedAt).toLocaleTimeString()}` : ''}`
                        : 'Sign in to load models'}
                  </span>
                </span>
                <select
                  aria-label="Default model"
                  disabled={!settings.apiKeySet || (!models.models.length && !settings.model)}
                  value={settings.model}
                  onChange={(e) => void update({ model: e.currentTarget.value })}
                >
                  <option value="">Auto (recommended)</option>
                  {settings.model && !models.models.some((m) => m.id === settings.model) && <option value={settings.model}>{settings.model}</option>}
                  {models.models.map((m) => (
                    <option key={m.id} value={m.id}>{m.name}{m.vendor ? ` · ${m.vendor}` : ''}{m.id !== m.name ? ` (${m.id})` : ''}{m.note ? ' · not enabled' : ''}{m.tools ? '' : ' (Ask only)'}</option>
                  ))}
                </select>
              </label>
              {models.error && <div class="item-col"><div class="result result-err" role="alert">{models.error}</div></div>}
              <div class="item">
                <button type="button" class="btn" disabled={!settings.apiKeySet || models.loading} onClick={() => void models.load(true)}><RefreshIcon size={14} /> Refresh models</button>
                <button type="button" class="btn btn-primary" disabled={!settings.apiKeySet || testing} onClick={() => void runTest()}>{testing ? 'Testing…' : 'Test connection'}</button>
              </div>
              {test && <div class="item-col"><div class={`result ${test.ok ? 'result-ok' : 'result-err'}`} role={test.ok ? 'status' : 'alert'}>{test.text}</div></div>}
            </Group>

            <AllModels models={models} />

            <Group title="Agent" footer="Agent mode acts on your included tabs. Changes always ask first unless you granted an allowance.">
              <Toggle title="Start plans automatically" sub="Only when every step is read-only" checked={settings.planAutoStart} onChange={(v) => void update({ planAutoStart: v })} />
              <NumberItem title="Max steps per task" value={settings.maxSteps} min={1} max={200} onChange={(v) => void update({ maxSteps: v })} />
              <NumberItem title="Question budget" sub="Questions per task" value={settings.questionBudget} min={0} max={20} onChange={(v) => void update({ questionBudget: v })} />
              <ListEditor
                title="Sensitive-field sites"
                sub="Sites where typing into password, card, or one-time-code fields is allowed. Leave empty unless you understand the risk."
                value={settings.sensitiveFieldSites}
                rows={3}
                onSave={(v) => void update({ sensitiveFieldSites: v })}
              />
            </Group>

            <Group title="Tabs and privacy" footer="Removing sensitive sites lets Co-Surfer read and act on banking, payment, and password-manager pages.">
              <Toggle title="Include the active tab" sub="Offer the tab you are viewing as context" checked={settings.includeActiveTab} onChange={(v) => void update({ includeActiveTab: v })} />
              <Toggle title="Allow incognito tabs" checked={settings.allowIncognito} onChange={(v) => void update({ allowIncognito: v })} />
              <NumberItem title="Max tabs in context" value={settings.maxTabs} min={1} max={20} onChange={(v) => void update({ maxTabs: v })} />
              <ListEditor title="Sensitive sites" sub="Never read or automated. One per line; * is a wildcard." value={settings.denylist} rows={7} onSave={(v) => void update({ denylist: v })} />
            </Group>

            <Allowances />
            <ActionLog />
            <Diagnostics />

            <Group title="Data">
              <div class="item">
                <div class="it-main"><span class="it-title">Attached files</span><span class="it-sub">Stored on this device only</span></div>
                <button type="button" class="btn btn-danger" onClick={() => void send({ type: 'attachment.clearAll' }).then(() => setNotice({ kind: 'info', text: 'All attached files were deleted.' }))}>Delete all</button>
              </div>
            </Group>

            <Group title="Advanced" footer="These identify Co-Surfer to GitHub's Copilot service as the GitHub Copilot CLI agent. GitHub decides which models to list from this identity and version, so change them only if models are missing or requests are rejected, then refresh models.">
              <label class="item">
                <span class="it-main"><span class="it-title">Integration ID</span></span>
                <input type="text" value={settings.integrationId} onBlur={(e) => e.currentTarget.value.trim() && e.currentTarget.value.trim() !== settings.integrationId && void update({ integrationId: e.currentTarget.value.trim() }).then(() => models.load(true))} />
              </label>
              <label class="item">
                <span class="it-main"><span class="it-title">Editor version</span><span class="it-sub">Reported to GitHub with the ID above</span></span>
                <input type="text" value={settings.editorVersion} onBlur={(e) => e.currentTarget.value.trim() && e.currentTarget.value.trim() !== settings.editorVersion && void update({ editorVersion: e.currentTarget.value.trim() }).then(() => models.load(true))} />
              </label>
              <label class="item">
                <span class="it-main"><span class="it-title">API version</span><span class="it-sub">Empty sends none</span></span>
                <input type="text" value={settings.apiVersion} onBlur={(e) => e.currentTarget.value.trim() !== settings.apiVersion && void update({ apiVersion: e.currentTarget.value.trim() }).then(() => models.load(true))} />
              </label>
            </Group>
          </>
        )}
      </div>
    </div>
  );
}
