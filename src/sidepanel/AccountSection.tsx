import { useEffect, useRef, useState } from 'preact/hooks';
import type { PublicSettings } from '@/shared/settings';
import { send } from './client';
import { CopyIcon, GitHubIcon } from './icons';

interface Flow {
  userCode: string;
  verificationUri: string;
}

const openTab = (url: string) => void chrome.tabs.create({ url });

// Sign in with GitHub (OAuth device flow, driven by polling from this page) or with a token.
export function AccountSection(props: { settings: PublicSettings; onSettings: (s: PublicSettings) => void; onChanged: () => void }) {
  const { settings } = props;
  const [clientId, setClientId] = useState(settings.clientId);
  const [flow, setFlow] = useState<Flow | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState('');
  const [copied, setCopied] = useState(false);
  const timer = useRef<number>();
  const interval = useRef(5);

  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => setClientId(settings.clientId), [settings.clientId]);

  async function refreshSettings() {
    const r = await send({ type: 'settings.get' });
    if (r.ok) props.onSettings(r.data);
    props.onChanged();
  }

  async function poll() {
    const r = await send({ type: 'auth.poll' });
    if (!r.ok) {
      setFlow(null);
      return setError(r.error);
    }
    switch (r.data.status) {
      case 'pending':
        timer.current = window.setTimeout(() => void poll(), interval.current * 1000);
        break;
      case 'slow_down':
        interval.current = r.data.interval;
        timer.current = window.setTimeout(() => void poll(), interval.current * 1000);
        break;
      case 'success':
        setFlow(null);
        await refreshSettings();
        break;
      case 'denied':
        setFlow(null);
        setError('Sign-in was declined on GitHub.');
        break;
      case 'expired':
        setFlow(null);
        setError('The code expired. Start again.');
        break;
      case 'error':
        setFlow(null);
        setError(r.data.message);
        break;
    }
  }

  async function begin() {
    setError('');
    setBusy(true);
    const r = await send({ type: 'auth.start', clientId });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setFlow({ userCode: r.data.userCode, verificationUri: r.data.verificationUri });
    interval.current = r.data.interval;
    void navigator.clipboard.writeText(r.data.userCode).then(() => setCopied(true)).catch(() => undefined);
    openTab(r.data.verificationUri);
    timer.current = window.setTimeout(() => void poll(), interval.current * 1000);
  }

  function cancel() {
    clearTimeout(timer.current);
    setFlow(null);
  }

  async function useToken() {
    setError('');
    setBusy(true);
    const r = await send({ type: 'auth.useToken', token });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setToken('');
    props.onSettings(r.data);
    props.onChanged();
  }

  async function signOut() {
    const r = await send({ type: 'auth.signout' });
    if (r.ok) {
      props.onSettings(r.data);
      props.onChanged();
    }
  }

  if (settings.apiKeySet) {
    return (
      <div class="group">
        <div class="item">
          <div class="avatar" aria-hidden="true">{(settings.authUser || 'G').slice(0, 1).toUpperCase()}</div>
          <div class="it-main">
            <span class="it-title">{settings.authUser ? `@${settings.authUser}` : 'Signed in'}</span>
            <span class="it-sub">{settings.authSource === 'oauth' ? 'Signed in with GitHub' : 'Using a personal access token'}</span>
          </div>
          <button type="button" class="btn btn-danger" onClick={() => void signOut()}>Sign out</button>
        </div>
      </div>
    );
  }

  return (
    <>
      <div class="group">
        {flow ? (
          <div class="item-col" role="status">
            <span class="it-title">Enter this code on GitHub</span>
            <div class="code-box" aria-label={`Code ${flow.userCode}`}>
              {flow.userCode}
              <button type="button" class="icon-btn" aria-label="Copy code" onClick={() => void navigator.clipboard.writeText(flow.userCode).then(() => setCopied(true))}>
                <CopyIcon />
              </button>
            </div>
            <span class="hint">{copied ? 'Code copied. ' : ''}GitHub opened in a new tab. Approve there and this page signs in automatically.</span>
            <div class="row">
              <button type="button" class="btn btn-primary" onClick={() => openTab(flow.verificationUri)}>Open GitHub again</button>
              <button type="button" class="btn" onClick={cancel}>Cancel</button>
            </div>
          </div>
        ) : (
          <div class="item-col">
            <button type="button" class="btn btn-primary btn-block" disabled={busy || !clientId.trim()} onClick={() => void begin()}>
              <GitHubIcon size={18} /> {busy ? 'Contacting GitHub…' : 'Sign in with GitHub'}
            </button>
            <label class="field">
              <span class="it-sub">OAuth app Client ID</span>
              <input
                type="text"
                value={clientId}
                placeholder="Iv1.xxxxxxxxxxxxxxxx or a 20-character ID"
                autocomplete="off"
                spellcheck={false}
                onInput={(e) => setClientId(e.currentTarget.value)}
                onBlur={() => clientId.trim() !== settings.clientId && void send({ type: 'settings.set', update: { clientId: clientId.trim() } })}
              />
            </label>
          </div>
        )}
        {error && <div class="item-col"><div class="result result-err" role="alert">{error}</div></div>}
      </div>

      <details class="group">
        <summary class="item">
          <div class="it-main"><span class="it-title">How to set up GitHub sign-in</span><span class="it-sub">One-time, about a minute</span></div>
        </summary>
        <div class="item-col">
          <ol class="plan">
            <li>Open <button type="button" class="link" onClick={() => openTab('https://github.com/settings/applications/new')}>GitHub, New OAuth App</button>.</li>
            <li>Use any name and homepage. For the callback URL, use <code>https://github.com/</code>.</li>
            <li>Tick <strong>Enable Device Flow</strong> and register the app.</li>
            <li>Copy its <strong>Client ID</strong> into the field above. No secret is needed.</li>
          </ol>
          <span class="hint">Your Copilot subscription provides the models. Co-Surfer never sees your GitHub password.</span>
        </div>
      </details>

      <details class="group">
        <summary class="item">
          <div class="it-main"><span class="it-title">Use a token instead</span><span class="it-sub">Fine-grained personal access token</span></div>
        </summary>
        <div class="item-col">
          <input type="password" autocomplete="off" placeholder="github_pat_…" value={token} onInput={(e) => setToken(e.currentTarget.value)} />
          <button type="button" class="btn btn-primary" disabled={busy || token.trim().length < 10} onClick={() => void useToken()}>{busy ? 'Checking…' : 'Connect'}</button>
          <span class="hint">Classic tokens (ghp_) are not supported by Copilot. The token stays on this device.</span>
        </div>
      </details>
    </>
  );
}
