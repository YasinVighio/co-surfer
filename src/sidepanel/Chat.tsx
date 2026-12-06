import { useEffect, useRef } from 'preact/hooks';
import { parseCitations } from '@/shared/citations';
import type { DisplayMessage, TabChip } from '@/shared/messages';
import { send } from './client';
import { CheckIcon, CopyIcon, GitHubIcon, XIcon } from './icons';

function Cited({ text, chips }: { text: string; chips: TabChip[] }) {
  return (
    <>
      {parseCitations(text).map((seg, i) => {
        if (seg.type === 'text') return seg.text;
        if (seg.type === 'tab') {
          const title = chips.find((c) => c.tabId === seg.tabId)?.title;
          return (
            <button key={i} type="button" class="cite" title={title ? `Go to: ${title}` : 'Go to tab'} onClick={() => void send({ type: 'tab.focus', tabId: seg.tabId })}>
              {seg.raw}
            </button>
          );
        }
        return <cite key={i} class="cite">{seg.raw}</cite>;
      })}
    </>
  );
}

const SUGGESTIONS = {
  ask: ['Summarize this page', 'What are the key points on this page?', 'Compare the tabs I added'],
  agent: ['Fill in the form on this page using my notes', 'Find the contact page and open it', 'Scroll down and tell me what is at the bottom'],
} as const;

export function Chat(props: {
  messages: DisplayMessage[];
  chips: TabChip[];
  busy: boolean;
  signedIn: boolean;
  mode: 'ask' | 'agent';
  onSuggest: (text: string) => void;
  onSignIn: () => void;
}) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => end.current?.scrollIntoView?.({ block: 'end' }), [props.messages, props.busy]);
  const last = props.messages.at(-1);
  const thinking = props.busy && (!last || last.role === 'user' || (last.role === 'step' && last.status !== 'running'));

  return (
    <section class="thread" aria-label="Conversation" aria-live="polite">
      {!props.messages.length && (
        <div class="empty">
          <img class="empty-logo" src="/logo.png" alt="" width="64" height="64" />
          <h2>{props.mode === 'agent' ? 'What should I do?' : 'Ask about this page'}</h2>
          {props.signedIn ? (
            <>
              <p>{props.mode === 'agent' ? 'I will show a plan and ask before changing anything.' : 'I can read the tabs and files you include.'}</p>
              <div class="suggest">
                {SUGGESTIONS[props.mode].map((s) => (
                  <button key={s} type="button" onClick={() => props.onSuggest(s)}>{s}</button>
                ))}
              </div>
            </>
          ) : (
            <>
              <p>Sign in with GitHub to use your Copilot models.</p>
              <button type="button" class="btn btn-primary" onClick={props.onSignIn}><GitHubIcon size={16} /> Sign in with GitHub</button>
            </>
          )}
        </div>
      )}
      {props.messages.map((m, i) =>
        m.role === 'step' ? (
          // FR-COP-06: step timeline entry with status, skill, and a short result.
          <div key={m.callId || i} class={`step step-${m.status}`}>
            <span class="st" aria-hidden="true">
              {m.status === 'done' ? <CheckIcon size={10} /> : m.status === 'error' ? <XIcon size={10} /> : null}
            </span>
            <strong>{m.name}</strong>
            {m.summary && <span class="muted"> {m.summary}</span>}
            <span class="sr-only"> ({m.status})</span>
          </div>
        ) : (
          <div key={i} class={`msg msg-${m.role}`}>
            <div class="msg-role">{m.role === 'user' ? 'You' : 'Co-Surfer'}</div>
            <div class="msg-text">{m.role === 'assistant' ? <Cited text={m.text} chips={props.chips} /> : m.text}</div>
            {m.role === 'assistant' && !props.busy && (
              <div class="msg-actions">
                <button type="button" class="link" onClick={() => void navigator.clipboard.writeText(m.text)}><CopyIcon size={12} /> Copy</button>
              </div>
            )}
          </div>
        ),
      )}
      {thinking && (
        <div class="typing" role="status" aria-label="Working">
          <i /><i /><i />
        </div>
      )}
      <div ref={end} />
    </section>
  );
}
