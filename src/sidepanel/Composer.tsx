import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { ContextView, TabListItem } from '@/shared/messages';
import { send } from './client';
import { ChevronDownIcon, PaperclipIcon, SendIcon, StopIcon, TabsIcon } from './icons';

const MENTION = /(^|\s)@([^\s@]*)$/;

export function Composer(props: {
  busy: boolean;
  locked: boolean;
  mode: 'ask' | 'agent';
  modelLabel: string;
  popover: ComponentChildren;
  prefill: { text: string; n: number };
  // Messages the user has sent before, oldest first, for recalling with the arrow keys.
  history: string[];
  onToggle: (which: 'tabs' | 'model') => void;
  onSend: (text: string) => void;
  onStop: () => void;
  onAttach: (files: File[]) => void;
  onView: (v: ContextView) => void;
  onStatus: (s: string) => void;
}) {
  const [text, setText] = useState('');
  const [mention, setMention] = useState<{ tabs: TabListItem[] } | null>(null);
  const [sel, setSel] = useState(0);
  const area = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  // Position while browsing sent messages (-1 = not browsing) and the draft to restore afterwards.
  const recall = useRef({ idx: -1, draft: '' });

  function showRecalled(value: string) {
    setText(value);
    setMention(null);
    // Put the caret at the end once the new text is in the box.
    requestAnimationFrame(() => {
      const el = area.current;
      if (el) el.selectionStart = el.selectionEnd = el.value.length;
    });
  }

  // Up and Down browse earlier messages when the caret is on the first or last line, so normal
  // cursor movement inside a multi-line message still works.
  function browseHistory(e: KeyboardEvent): boolean {
    const el = e.currentTarget as HTMLTextAreaElement;
    if (e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || el.selectionStart !== el.selectionEnd) return false;
    const before = el.value.slice(0, el.selectionStart);
    const after = el.value.slice(el.selectionEnd);
    const r = recall.current;
    if (e.key === 'ArrowUp' && !before.includes('\n') && props.history.length) {
      const next = r.idx + 1;
      if (next >= props.history.length) return true;
      if (r.idx === -1) r.draft = text;
      r.idx = next;
      showRecalled(props.history[props.history.length - 1 - next]!);
      return true;
    }
    if (e.key === 'ArrowDown' && r.idx >= 0 && !after.includes('\n')) {
      r.idx -= 1;
      showRecalled(r.idx === -1 ? r.draft : props.history[props.history.length - 1 - r.idx]!);
      return true;
    }
    return false;
  }

  // Suggestion chips in the empty state drop their text into the box.
  useEffect(() => {
    if (props.prefill.n > 0) {
      setText(props.prefill.text);
      area.current?.focus();
    }
  }, [props.prefill.n]);

  // Grow the box with its content, up to the CSS max height.
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [text]);

  // Mentions offer only tabs that are readable and not yet included (FR-COP-10, FR-TAB-03).
  async function updateMention(value: string, caret: number) {
    const m = MENTION.exec(value.slice(0, caret));
    if (!m) return setMention(null);
    const q = (m[2] ?? '').toLowerCase();
    const r = await send({ type: 'tabs.list' });
    if (!r.ok) return setMention(null);
    const tabs = r.data.tabs.filter((t) => !t.blocked && !t.included && `${t.title} ${t.url}`.toLowerCase().includes(q)).slice(0, 6);
    setSel(0);
    setMention(tabs.length ? { tabs } : null);
  }

  async function pick(tab: TabListItem) {
    const caret = area.current?.selectionStart ?? text.length;
    const before = text.slice(0, caret).replace(MENTION, '$1');
    setText(before + text.slice(caret));
    setMention(null);
    const r = await send({ type: 'context.addTabs', tabIds: [tab.tabId] });
    if (r.ok) {
      props.onView(r.data);
      props.onStatus(r.data.notice ?? '');
    } else props.onStatus(r.error);
    area.current?.focus();
  }

  function submit() {
    const t = text.trim();
    if (!t || props.busy || props.locked) return;
    props.onSend(t);
    recall.current = { idx: -1, draft: '' };
    setText('');
  }

  function onKeyDown(e: KeyboardEvent) {
    if (mention) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setSel((sel + 1) % mention.tabs.length); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setSel((sel - 1 + mention.tabs.length) % mention.tabs.length); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); void pick(mention.tabs[sel]!); return; }
      if (e.key === 'Escape') { e.preventDefault(); setMention(null); return; }
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      submit();
      return;
    }
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && browseHistory(e)) e.preventDefault();
  }

  function onPaste(e: ClipboardEvent) {
    const files = Array.from(e.clipboardData?.files ?? []);
    if (files.length) {
      e.preventDefault();
      props.onAttach(files);
    }
  }

  useEffect(() => {
    if (!props.busy) area.current?.focus();
  }, [props.busy]);

  return (
    <div class="composer-wrap">
      {props.popover}
      {mention && (
        <ul class="mentions" role="listbox" aria-label="Tabs to add">
          {mention.tabs.map((t, i) => (
            <li key={t.tabId} role="option" aria-selected={i === sel} class={i === sel ? 'sel' : ''} onMouseDown={(e) => { e.preventDefault(); void pick(t); }}>
              {t.title || t.url}
            </li>
          ))}
        </ul>
      )}
      <form class="composer" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <textarea
          ref={area}
          rows={1}
          aria-label="Message"
          disabled={props.locked}
          placeholder={
            props.locked
              ? 'Answer the question above, or stop the task.'
              : props.mode === 'agent'
                ? 'Tell me what to do in the browser…'
                : 'Ask about your tabs and files…'
          }
          value={text}
          onInput={(e) => {
            const el = e.currentTarget;
            // Typing ends history browsing; the edited text becomes the new draft.
            recall.current = { idx: -1, draft: '' };
            setText(el.value);
            void updateMention(el.value, el.selectionStart);
          }}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
        />
        <div class="toolbar">
          <input
            ref={fileInput}
            type="file"
            accept=".txt,.md,.markdown,text/plain,text/markdown"
            multiple
            hidden
            onChange={(e) => {
              props.onAttach(Array.from(e.currentTarget.files ?? []));
              e.currentTarget.value = '';
            }}
          />
          <button type="button" class="icon-btn" aria-label="Attach file" title="Attach .txt or .md files" onClick={() => fileInput.current?.click()}>
            <PaperclipIcon />
          </button>
          <button type="button" class="icon-btn" aria-label="Choose tabs" title="Choose tabs" onClick={() => props.onToggle('tabs')}>
            <TabsIcon />
          </button>
          <button type="button" class="pill" aria-label={`Model: ${props.modelLabel}. Change model`} onClick={() => props.onToggle('model')}>
            <span>{props.modelLabel}</span>
            <ChevronDownIcon size={13} />
          </button>
          <span class="spacer" />
          {props.busy ? (
            <button type="button" class="send-btn stop" aria-label="Stop" onClick={props.onStop}>
              <StopIcon />
            </button>
          ) : (
            <button type="submit" class="send-btn" aria-label="Send" disabled={!text.trim() || props.locked}>
              <SendIcon />
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
