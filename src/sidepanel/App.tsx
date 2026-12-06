import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { DisplayMessage, WorkerPortMessage } from '@/shared/messages';
import { pickDefaultModel } from '@/shared/models';
import type { PublicSettings } from '@/shared/settings';
import type { Answer, Card, TaskStatus } from '@/shared/tasks';
import { Banner, type Notice } from './Banner';
import { Chat } from './Chat';
import { Composer } from './Composer';
import { ContextChips, TabPicker } from './ContextBar';
import { ModelPicker } from './ModelPicker';
import { PendingCard } from './QuestionCard';
import { SettingsPage } from './SettingsPage';
import { createChatPort, type ChatPort } from './chatPort';
import { send } from './client';
import { GearIcon, PlusIcon } from './icons';
import { parseFile } from './parseFile';
import { useContextView } from './useContextView';
import { useModels } from './useModels';

const WARN_KEY = 'fileWarningAck';
const MODE_KEY = 'uiMode';
const MODEL_KEY = 'uiModel';
type ChatMode = 'ask' | 'agent';

// Messages from components arrive as plain strings; these read as problems rather than status.
const LOOKS_LIKE_ERROR = /could not|couldn't|failed|not signed|rejected|denied|error|unable|went wrong|up to \d|remove one|exceed|too large|not supported|invalid|only \.txt|lost/i;

export function App() {
  const [settings, setSettings] = useState<PublicSettings | null>(null);
  const [messages, setMessages] = useState<DisplayMessage[]>([]);
  const [liveText, setLiveText] = useState('');
  const [status, setTaskStatus] = useState<TaskStatus>('idle');
  const [pending, setPending] = useState<Card | null>(null);
  const [mode, setMode] = useState<ChatMode>('ask');
  const [notice, setNotice] = useState<Notice | null>(null);
  const [warnAck, setWarnAck] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [page, setPage] = useState(false);
  const [popover, setPopover] = useState<'tabs' | 'model' | null>(null);
  const [selectedModel, setSelectedModel] = useState('');
  const [prefill, setPrefill] = useState({ text: '', n: 0 });
  const { view, setView, refresh } = useContextView();
  const models = useModels(!!settings?.apiKeySet);
  const port = useRef<ChatPort>();

  const say = (text: string) => setNotice(text ? { text, kind: LOOKS_LIKE_ERROR.test(text) ? 'error' : 'info' } : null);
  const fail = (text: string) => setNotice({ text, kind: 'error' });

  // The model used for the next message: the user's pick, else their default; Agent mode needs a
  // model that supports tools, so it falls back to the best tool-capable one.
  const defaultId = useMemo(() => pickDefaultModel(models.models, settings?.model ?? ''), [models.models, settings?.model]);
  const effective = useMemo(() => {
    const chosen = models.models.find((m) => m.id === selectedModel) ?? models.models.find((m) => m.id === defaultId);
    if (mode === 'agent' && chosen && !chosen.tools) {
      const id = pickDefaultModel(models.models.filter((m) => m.tools), '');
      return models.models.find((m) => m.id === id) ?? chosen;
    }
    return chosen;
  }, [models.models, defaultId, selectedModel, mode]);

  // Changing the default in Settings applies right away, replacing any earlier pick made in the chat.
  function onSettingsChanged(s: PublicSettings) {
    if (settings && s.model !== settings.model) {
      setSelectedModel('');
      void chrome.storage.local.remove(MODEL_KEY);
    }
    setSettings(s);
    void refresh();
  }

  // The worker persists history after every step, so the panel re-reads it at each event and only
  // keeps the in-flight streamed text itself.
  async function sync() {
    const [m, t] = await Promise.all([send({ type: 'chat.get' }), send({ type: 'task.state' })]);
    if (m.ok) setMessages(m.data.messages);
    if (t.ok) {
      setTaskStatus(t.data.status);
      setPending(t.data.pending ?? null);
      if (t.data.status === 'idle') setLiveText('');
    }
    void refresh();
  }

  useEffect(() => {
    void send({ type: 'settings.get' }).then((r) => (r.ok ? setSettings(r.data) : fail(r.error)));
    void sync();
    void chrome.storage.session.get(WARN_KEY).then((v) => setWarnAck(v[WARN_KEY] === true));
    void chrome.storage.local.get([MODE_KEY, MODEL_KEY]).then((v) => {
      if (v[MODE_KEY] === 'agent') setMode('agent');
      if (typeof v[MODEL_KEY] === 'string') setSelectedModel(v[MODEL_KEY]);
    });

    const onEvent = (e: WorkerPortMessage) => {
      switch (e.type) {
        case 'chat.delta':
          setLiveText((t) => t + e.text);
          break;
        case 'chat.step':
          setLiveText('');
          void sync();
          break;
        case 'task.question':
          setPending(e.card);
          setLiveText('');
          void sync();
          break;
        case 'task.status':
          setTaskStatus(e.status);
          if (e.status !== 'waiting_for_user') setPending(null);
          if (e.status !== 'running') void sync();
          break;
        case 'chat.error':
          fail(e.error);
          setLiveText('');
          void sync();
          break;
        case 'chat.done':
          setLiveText('');
          void sync();
          break;
      }
    };
    port.current = createChatPort(onEvent, () => {
      fail('Connection to the background worker was lost. Try again.');
      void sync();
    });
    return () => port.current?.close();
  }, []);

  // Status notices fade out on their own; errors stay until dismissed.
  useEffect(() => {
    if (notice?.kind !== 'info') return;
    const t = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  function changeMode(m: ChatMode) {
    setMode(m);
    void chrome.storage.local.set({ [MODE_KEY]: m });
  }

  function chooseModel(id: string) {
    setSelectedModel(id);
    setPopover(null);
    void chrome.storage.local.set({ [MODEL_KEY]: id });
  }

  function sendMessage(text: string) {
    setNotice(null);
    setLiveText('');
    setPopover(null);
    setTaskStatus('running');
    setMessages((m) => [...m, { role: 'user', text }]);
    port.current?.send({ type: 'chat.send', text, mode, ...(effective ? { model: effective.id } : {}) });
  }

  function answer(card: Card, a: Answer) {
    setPending(null);
    port.current?.send({ type: 'task.answer', cardId: card.id, answer: a });
  }

  async function attachFiles(files: File[]) {
    for (const file of files) {
      say(`Reading ${file.name}…`);
      const parsed = await parseFile(file);
      if (!parsed.ok) {
        fail(parsed.error);
        continue;
      }
      const r = await send({ type: 'attachment.add', parsed: parsed.parsed });
      if (r.ok) {
        setView(r.data);
        say(`Attached ${file.name}.`);
      } else fail(r.error);
    }
  }

  async function toggleActive(on: boolean) {
    const r = await send({ type: 'settings.set', update: { includeActiveTab: on } });
    if (r.ok) setSettings(r.data);
    await refresh();
  }

  async function newChat() {
    const r = await send({ type: 'chat.new' });
    if (r.ok) setView(r.data);
    else fail(r.error);
    setMessages([]);
    setLiveText('');
    setPending(null);
    setTaskStatus('idle');
    setNotice(null);
  }

  const display = useMemo<DisplayMessage[]>(() => (liveText ? [...messages, { role: 'assistant', text: liveText }] : messages), [messages, liveText]);
  // Earlier messages the user sent, for recalling with the up arrow.
  const sentMessages = useMemo(() => messages.flatMap((m) => (m.role === 'user' ? [m.text] : [])), [messages]);
  const busy = status === 'running';
  const signedIn = !!settings?.apiKeySet;
  // FR-FIL-12: say once per session that included file content goes to the model provider.
  const showWarn = view.attachments.length > 0 && !warnAck;

  const popoverNode =
    popover === 'tabs' ? (
      <TabPicker includeActive={settings?.includeActiveTab ?? true} onToggleActive={(on) => void toggleActive(on)} onView={setView} onStatus={say} onClose={() => setPopover(null)} />
    ) : popover === 'model' ? (
      <ModelPicker
        models={models.models}
        selectedId={effective?.id ?? ''}
        defaultId={defaultId}
        agent={mode === 'agent'}
        loading={models.loading}
        error={signedIn ? models.error : 'You are not signed in. Open Settings and sign in with GitHub.'}
        onSelect={chooseModel}
        onRetry={() => void models.load(true)}
        onSettings={() => { setPopover(null); setPage(true); }}
        onClose={() => setPopover(null)}
      />
    ) : null;

  return (
    <main
      class={`app${dragging ? ' dragging' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDragging(false); }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void attachFiles(Array.from(e.dataTransfer?.files ?? []));
      }}
    >
      <header class="topbar">
        <h1 class="brand"><img class="brand-logo" src="/logo.png" alt="" width="26" height="26" />Co-Surfer</h1>
        <span class="spacer" />
        <div class="seg" role="radiogroup" aria-label="Mode">
          <button type="button" role="radio" aria-checked={mode === 'ask'} disabled={status !== 'idle'} onClick={() => changeMode('ask')}>Ask</button>
          <button type="button" role="radio" aria-checked="false" disabled title="Coming in a later phase">Explore</button>
          <button type="button" role="radio" aria-checked={mode === 'agent'} disabled={status !== 'idle'} onClick={() => changeMode('agent')}>Agent</button>
        </div>
        <button type="button" class="icon-btn" aria-label="New chat" title="New chat" disabled={busy} onClick={() => void newChat()}><PlusIcon /></button>
        <button type="button" class="icon-btn" aria-label="Settings" title="Settings" onClick={() => setPage(true)}><GearIcon /></button>
      </header>

      <Chat
        messages={display}
        chips={view.chips}
        busy={busy}
        signedIn={signedIn}
        mode={mode}
        onSuggest={(text) => setPrefill((p) => ({ text, n: p.n + 1 }))}
        onSignIn={() => setPage(true)}
      />

      {status === 'interrupted' && (
        <div class="banner banner-info" role="alert">
          <div class="b-body">
            <span>The task was interrupted. Continue where it left off, or stop it.</span>
            <div class="row">
              <button type="button" class="btn btn-primary" onClick={() => port.current?.send({ type: 'task.resume' })}>Continue</button>
              <button type="button" class="btn" onClick={() => port.current?.send({ type: 'chat.stop' })}>Stop</button>
            </div>
          </div>
        </div>
      )}

      {pending && <PendingCard card={pending} onAnswer={(a) => answer(pending, a)} onCancel={() => answer(pending, { kind: 'cancel' })} />}

      {showWarn && (
        <div class="banner banner-info" role="alert">
          <div class="b-body">
            <span>Content of included files and tabs is sent to GitHub Copilot to answer your questions.</span>
            <div><button type="button" class="btn" onClick={() => { setWarnAck(true); void chrome.storage.session.set({ [WARN_KEY]: true }); }}>Got it</button></div>
          </div>
        </div>
      )}

      {notice && <Banner notice={notice} onDismiss={() => setNotice(null)} onSettings={() => setPage(true)} />}

      <ContextChips view={view} onView={setView} onToggleActive={(on) => void toggleActive(on)} onStatus={say} />
      <Composer
        busy={busy}
        locked={status !== 'idle' && !busy}
        mode={mode}
        modelLabel={signedIn ? (effective?.name ?? (models.loading ? 'Loading…' : 'Model')) : 'Sign in'}
        popover={popoverNode}
        prefill={prefill}
        history={sentMessages}
        onToggle={(which) => setPopover((p) => (p === which ? null : which))}
        onSend={sendMessage}
        onStop={() => port.current?.send({ type: 'chat.stop' })}
        onAttach={(f) => void attachFiles(f)}
        onView={setView}
        onStatus={say}
      />

      {page && (
        <SettingsPage
          settings={settings}
          models={models}
          onSettings={onSettingsChanged}
          onClose={() => setPage(false)}
        />
      )}
    </main>
  );
}
