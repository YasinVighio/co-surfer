import { useEffect, useRef, useState } from 'preact/hooks';
import type { Answer, Card, Question } from '@/shared/tasks';

type Props = { card: Card; onAnswer: (answer: Answer) => void; onCancel: () => void };

const RISK_LABEL = { read: 'Read', write: 'Changes something', irreversible: 'Cannot be undone' } as const;

// ---- Approval (FR-ASK-12, FR-COP-07) --------------------------------------------------------

function ApprovalCard({ card, onAnswer }: Props) {
  const a = card.approval!;
  const [edited, setEdited] = useState(a.editable?.value ?? '');
  const [allowance, setAllowance] = useState(false);
  const approveBtn = useRef<HTMLButtonElement>(null);
  const denyBtn = useRef<HTMLButtonElement>(null);

  // Irreversible actions default focus to Deny so a stray Enter can never approve them.
  useEffect(() => (a.risk === 'irreversible' ? denyBtn : approveBtn).current?.focus(), []);

  const approve = () =>
    onAnswer({
      kind: 'approval',
      decision: 'approve',
      ...(a.editable && edited !== a.editable.value ? { edited } : {}),
      ...(allowance ? { allowance: true } : {}),
    });
  const deny = () => onAnswer({ kind: 'approval', decision: 'deny' });

  return (
    <section class={`card card-${a.risk}`} role="alertdialog" aria-label="Approval needed" onKeyDown={(e) => e.key === 'Escape' && deny()}>
      <div class="card-head">
        <span class={`risk risk-${a.risk}`}>{RISK_LABEL[a.risk]}</span>
        <strong>Approve this action?</strong>
      </div>
      <p class="card-action">{a.action}</p>
      {a.target && <p class="muted">Target: {a.target}</p>}
      {a.origin && <p class="muted">Site: {a.origin}</p>}
      {a.editable ? (
        <label>
          {a.editable.label}
          <textarea rows={2} value={edited} onInput={(e) => setEdited(e.currentTarget.value)} />
        </label>
      ) : (
        a.values && <p class="values">Value: {a.values}</p>
      )}
      {a.warning && <p class="warn">{a.warning}</p>}
      {a.canAllow && (
        <label class="inline">
          <span class="switch">
            <input type="checkbox" checked={allowance} onChange={(e) => setAllowance(e.currentTarget.checked)} />
            <i />
          </span>
          Allow this kind of action on this site for 15 minutes
        </label>
      )}
      <div class="row">
        <button type="button" class="btn btn-primary" ref={approveBtn} onClick={approve}>Approve</button>
        <button type="button" class={`btn${a.risk === 'irreversible' ? ' btn-danger' : ''}`} ref={denyBtn} onClick={deny}>Deny</button>
      </div>
    </section>
  );
}

// ---- Plan (FR-COP-05) ------------------------------------------------------------------------

function PlanCard({ card, onAnswer }: Props) {
  const steps = card.plan!.steps;
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(steps.map((s) => s.intent).join('\n'));
  const approve = () => {
    const edited = text.split('\n').map((l) => l.trim()).filter(Boolean);
    const changed = editing && edited.join('\n') !== steps.map((s) => s.intent).join('\n');
    onAnswer({ kind: 'plan', decision: 'approve', ...(changed ? { steps: edited } : {}) });
  };
  return (
    <section class="card" role="dialog" aria-label="Plan" onKeyDown={(e) => e.key === 'Escape' && onAnswer({ kind: 'plan', decision: 'reject' })}>
      <div class="card-head"><strong>Proposed plan</strong></div>
      {editing ? (
        <label>
          One step per line
          <textarea rows={Math.min(10, steps.length + 2)} value={text} onInput={(e) => setText(e.currentTarget.value)} />
        </label>
      ) : (
        <ol class="plan">
          {steps.map((s, i) => (
            <li key={i}>
              {s.intent} {s.risk && s.risk !== 'read' && <span class={`risk risk-${s.risk}`}>{s.risk}</span>}
            </li>
          ))}
        </ol>
      )}
      <div class="row">
        <button type="button" class="btn btn-primary" autofocus onClick={approve}>Approve</button>
        <button type="button" class="btn" onClick={() => setEditing(!editing)}>{editing ? 'Stop editing' : 'Edit'}</button>
        <button type="button" class="btn" onClick={() => onAnswer({ kind: 'plan', decision: 'reject' })}>Reject</button>
      </div>
    </section>
  );
}

// ---- Questions (FR-ASK-02..05, FR-ASK-15) ----------------------------------------------------

type Value = { picked: string[]; other: string };

function QuestionView({ q, value, onChange, focusFirst }: { q: Question; value: Value; onChange: (v: Value) => void; focusFirst: boolean }) {
  const first = useRef<HTMLElement>(null);
  useEffect(() => {
    if (focusFirst) first.current?.focus();
  }, []);
  const isChoice = q.type === 'single_choice' || q.type === 'multi_choice';
  const multi = q.type === 'multi_choice';
  const toggle = (label: string) =>
    onChange({
      ...value,
      picked: multi ? (value.picked.includes(label) ? value.picked.filter((p) => p !== label) : [...value.picked, label]) : [label],
      ...(multi ? {} : { other: '' }),
    });

  return (
    <fieldset class="question">
      <legend>{q.prompt}</legend>
      {q.description && <p class="muted">{q.description}</p>}
      {isChoice &&
        q.options!.map((o, i) => (
          <label class="inline option" key={o.label}>
            <input
              ref={i === 0 ? (first as { current: HTMLInputElement | null }) : undefined}
              type={multi ? 'checkbox' : 'radio'}
              name={q.id}
              data-option={i + 1}
              checked={value.picked.includes(o.label)}
              onChange={() => toggle(o.label)}
            />
            <span>
              {i + 1}. {o.label}
              {o.recommended && <span class="badge"> recommended</span>}
              {o.description && <span class="muted"> {o.description}</span>}
            </span>
          </label>
        ))}
      {isChoice && (
        <label>
          Other
          <input
            value={value.other}
            placeholder="Type your own answer"
            onInput={(e) => onChange({ picked: multi ? value.picked : [], other: e.currentTarget.value })}
          />
        </label>
      )}
      {q.type === 'confirm' &&
        ['Yes', 'No'].map((l, i) => (
          <label class="inline" key={l}>
            <input ref={i === 0 ? (first as { current: HTMLInputElement | null }) : undefined} type="radio" name={q.id} checked={value.picked[0] === l.toLowerCase()} onChange={() => onChange({ picked: [l.toLowerCase()], other: '' })} />
            {l}
          </label>
        ))}
      {q.type === 'text' && (
        <textarea ref={first as { current: HTMLTextAreaElement | null }} rows={2} aria-label={q.prompt} value={value.other} onInput={(e) => onChange({ picked: [], other: e.currentTarget.value })} />
      )}
      {q.type === 'number' && (
        <input ref={first as { current: HTMLInputElement | null }} type="number" aria-label={q.prompt} value={value.other} onInput={(e) => onChange({ picked: [], other: e.currentTarget.value })} />
      )}
    </fieldset>
  );
}

function AskCard({ card, onAnswer, onCancel }: Props) {
  const questions = card.questions!;
  const [values, setValues] = useState<Record<string, Value>>(() => Object.fromEntries(questions.map((q) => [q.id, { picked: [], other: '' }])));

  const answered = (q: Question) => {
    const v = values[q.id]!;
    return v.picked.length > 0 || v.other.trim().length > 0;
  };
  const ready = questions.every(answered);

  function submit() {
    if (!ready) return;
    onAnswer({
      kind: 'answers',
      answers: questions.map((q) => {
        const v = values[q.id]!;
        const typed = v.other.trim();
        return { id: q.id, values: [...v.picked, ...(typed ? [typed] : [])] };
      }),
    });
  }

  function onKeyDown(e: KeyboardEvent) {
    const t = e.target as HTMLElement;
    const typing = t instanceof HTMLTextAreaElement || (t instanceof HTMLInputElement && t.type !== 'radio' && t.type !== 'checkbox');
    if (e.key === 'Escape') return onAnswer({ kind: 'skip' });
    if (e.key === 'Enter' && !(t instanceof HTMLTextAreaElement && !e.ctrlKey) && !(t instanceof HTMLButtonElement)) {
      e.preventDefault();
      return submit();
    }
    // Number keys choose an option of the first choice question when not typing.
    if (!typing && /^[1-4]$/.test(e.key)) {
      const q = questions.find((x) => x.options);
      const o = q?.options?.[Number(e.key) - 1];
      if (q && o) {
        const multi = q.type === 'multi_choice';
        const v = values[q.id]!;
        setValues({ ...values, [q.id]: { other: multi ? v.other : '', picked: multi ? (v.picked.includes(o.label) ? v.picked.filter((p) => p !== o.label) : [...v.picked, o.label]) : [o.label] } });
      }
    }
  }

  return (
    <section class="card" role="dialog" aria-label="Question from Co-Surfer" onKeyDown={onKeyDown}>
      <div class="card-head"><strong>{questions.length > 1 ? 'A few questions' : 'A question'}</strong></div>
      {questions.map((q, i) => (
        <QuestionView key={q.id} q={q} focusFirst={i === 0} value={values[q.id]!} onChange={(v) => setValues({ ...values, [q.id]: v })} />
      ))}
      <div class="row">
        <button type="button" class="btn btn-primary" disabled={!ready} onClick={submit}>Submit</button>
        <button type="button" class="btn" onClick={() => onAnswer({ kind: 'skip' })}>Skip</button>
        <button type="button" class="btn btn-ghost" onClick={onCancel}>Cancel task</button>
      </div>
      <p class="muted hint">Enter to submit, Esc to skip, 1-4 to choose.</p>
    </section>
  );
}

export function PendingCard(props: Props) {
  if (props.card.kind === 'approval') return <ApprovalCard {...props} />;
  if (props.card.kind === 'plan') return <PlanCard {...props} />;
  return <AskCard {...props} />;
}
