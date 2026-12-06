import { useEffect, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { DiagnosticEntry } from '@/shared/diagnostics';
import type { PublicSettings, SettingsUpdate } from '@/shared/settings';
import type { ActionLogEntry, Allowance } from '@/shared/tasks';
import type { QuotaSummary } from '@/shared/quota';
import type { UsageSummary } from '@/shared/usage';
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

const fmt = (n: number) => (n >= 10_000 ? `${(n / 1000).toFixed(n >= 100_000 ? 0 : 1)}k` : String(n));

function CopilotQuota({ signedIn }: { signedIn: boolean }) {
  const [q, setQ] = useState<QuotaSummary | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const load = async () => {
    setBusy(true);
    const r = await send({ type: 'quota.get' });
    setBusy(false);
    if (r.ok) {
      setQ(r.data);
      setError('');
    } else setError(r.error);
  };
  useEffect(() => {
    if (signedIn) void load();
  }, [signedIn]);
  const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
  const asText = () =>
    q ? [`Plan: ${q.plan ?? 'unknown'}${q.resetDate ? `, resets ${q.resetDate}` : ''}`, ...q.quotas.map((x) => `${x.label}: ${x.unlimited ? 'unlimited' : `${num(x.used ?? 0)} of ${num(x.entitlement ?? 0)} used (${Math.round(x.percentUsed ?? 0)}%)`}`)].join('\n') : '';
  return (
    <Group title="Copilot allowance" footer="What GitHub reports for your whole account, including use in VS Code and on github.com. Premium requests are counted by GitHub per request and model, not in tokens. GitHub does not publish this endpoint, so it may be unavailable for some accounts.">
      {!signedIn && <div class="item"><span class="muted">Sign in to see your allowance.</span></div>}
      {error && <div class="item-col"><div class="result result-err" role="alert">{error}</div></div>}
      {q && (
        <>
          <div class="item">
            <div class="it-main">
              <span class="it-title">Plan</span>
              <span class="it-sub">{q.resetDate ? `Resets ${new Date(q.resetDate).toLocaleDateString()}` : 'Reset date not reported'}</span>
            </div>
            <span class="it-value">{q.plan ?? 'Unknown'}</span>
          </div>
          {q.quotas.map((x) => (
            <div class="item-col" key={x.id}>
              <div class="quota-head">
                <span class="it-title">{x.label}</span>
                <span class="it-value">{x.unlimited ? 'Unlimited' : `${num(x.used ?? 0)} / ${num(x.entitlement ?? 0)}`}</span>
              </div>
              {!x.unlimited && (
                <>
                  <div class="quota-track" role="progressbar" aria-label={`${x.label} used`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(x.percentUsed ?? 0)}>
                    <div class={`quota-fill${(x.percentUsed ?? 0) >= 90 ? ' quota-high' : ''}`} style={{ width: `${x.percentUsed ?? 0}%` }} />
                  </div>
                  <span class="it-sub">{Math.round(x.percentUsed ?? 0)}% used{x.remaining !== undefined ? ` · ${num(x.remaining)} left` : ''}{x.overage ? ` · ${num(x.overage)} over the allowance` : ''}</span>
                </>
              )}
            </div>
          ))}
          {q.quotas.length === 0 && <div class="item"><span class="muted">GitHub did not report any allowance details for this account.</span></div>}
        </>
      )}
      <div class="item">
        {q && <CopyButton text={asText} />}
        <button type="button" class="btn" disabled={!signedIn || busy} onClick={() => void load()}><RefreshIcon size={14} /> {busy ? 'Loading…' : 'Refresh'}</button>
      </div>
    </Group>
  );
}

function TokenUsage() {
  const [u, setU] = useState<UsageSummary | null>(null);
  const load = () => send({ type: 'usage.get' }).then((r) => r.ok && setU(r.data));
  useEffect(() => void load(), []);
  if (!u) return null;
  const sum = (days: UsageSummary['days']) => days.reduce((a, d) => ({ calls: a.calls + d.calls, prompt: a.prompt + d.prompt, completion: a.completion + d.completion }), { calls: 0, prompt: 0, completion: 0 });
  const today = sum(u.days.slice(-1));
  const week = sum(u.days.slice(-7));
  const total = u.byModel.reduce((a, m) => ({ calls: a.calls + m.calls, prompt: a.prompt + m.prompt, completion: a.completion + m.completion }), { calls: 0, prompt: 0, completion: 0 });
  const peak = Math.max(1, ...u.days.map((d) => d.prompt + d.completion));
  const row = (label: string, t: { calls: number; prompt: number; completion: number }) => (
    <div class="item">
      <div class="it-main">
        <span class="it-title">{label}</span>
        <span class="it-sub">{t.calls} request{t.calls === 1 ? '' : 's'} · {fmt(t.prompt)} in · {fmt(t.completion)} out</span>
      </div>
      <span class="it-value">{fmt(t.prompt + t.completion)}</span>
    </div>
  );
  const asText = () =>
    [
      `Tokens since ${stamp(u.since)}: ${total.prompt} in, ${total.completion} out, ${total.calls} requests`,
      ...u.byModel.map((m) => `${m.model}: ${m.prompt} in, ${m.completion} out, ${m.calls} requests`),
      ...u.recent.map((c) => `${stamp(c.at)} ${c.model}: ${c.prompt} in, ${c.completion} out${c.estimated ? ' (estimated)' : ''}`),
    ].join('\n');
  return (
    <Group title="Token usage" footer={`Counted on this device since ${new Date(u.since).toLocaleDateString()}. "In" is what was sent to the model (the conversation, page reads and tool list), "out" is what it wrote.${u.estimatedCalls ? ` ${u.estimatedCalls} request(s) were estimated because GitHub did not report usage.` : ''}`}>
      {row('Today', today)}
      {row('Last 7 days', week)}
      {row('All time', total)}
      <div class="item-col">
        <div class="usage-bars" role="img" aria-label="Tokens per day, last 14 days">
          {u.days.map((d) => (
            <div key={d.date} class="usage-col" title={`${d.date}: ${d.prompt + d.completion} tokens`}>
              <div class="usage-bar" style={{ height: `${Math.max(2, ((d.prompt + d.completion) / peak) * 100)}%` }} />
            </div>
          ))}
        </div>
        <span class="it-sub">Last 14 days</span>
      </div>
      {u.byModel.map((m) => row(m.model, m))}
      {u.recent.length > 0 && (
        <details>
          <summary class="item"><div class="it-main"><span class="it-title">Recent requests</span></div></summary>
          <ul class="plain log">
            {u.recent.map((c, i) => (
              <li key={i}>
                <span class="muted">{new Date(c.at).toLocaleTimeString()}</span> {c.model}: {c.prompt} in, {c.completion} out{c.estimated && <span class="muted"> (estimated)</span>}
              </li>
            ))}
          </ul>
        </details>
      )}
      <div class="item">
        <CopyButton text={asText} />
        <button type="button" class="btn" onClick={() => void load()}>Refresh</button>
        <button type="button" class="btn btn-danger" onClick={() => void send({ type: 'usage.clear' }).then(() => load())}>Reset</button>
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

  // The debugger permission is optional; Chrome asks the user when it is first turned on.
  async function setDevTools(on: boolean) {
    if (on) {
      const granted = await chrome.permissions.request({ permissions: ['debugger'] });
      if (!granted) {
        setNotice({ kind: 'error', text: 'Developer tools access needs the "debugger" permission, which was not granted.' });
        return;
      }
    } else {
      await chrome.permissions.remove({ permissions: ['debugger'] });
    }
    await update({ devTools: on });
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

            <Group title="Agent" footer="By default every change (typing, clicking buttons that change things, submitting forms) asks first. Passwords, card numbers and one-time codes are never typed, whatever you choose here.">
              <Toggle title="Allow all actions" sub="Run typing, clicks and form submissions without asking each time" checked={settings.allowAllActions} onChange={(v) => void update({ allowAllActions: v })} />
              {settings.allowAllActions && (
                <Toggle title="Include irreversible actions" sub="Also skip approval for purchases, deletions and similar. Use with care." checked={settings.allowIrreversible} onChange={(v) => void update({ allowIrreversible: v })} />
              )}
              <Toggle title="Developer tools access" sub="Read the page's console and network log and use real mouse hover. Chrome will show a debugging banner on the tab." checked={settings.devTools} onChange={(v) => void setDevTools(v)} />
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
            <CopilotQuota signedIn={settings.apiKeySet} />
            <TokenUsage />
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
