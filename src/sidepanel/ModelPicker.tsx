import { useEffect, useRef } from 'preact/hooks';
import type { ModelInfo } from '@/shared/models';
import { CheckIcon, RefreshIcon } from './icons';

export function ModelPicker(props: {
  models: ModelInfo[];
  selectedId: string;
  defaultId: string;
  agent: boolean;
  loading: boolean;
  error: string;
  onSelect: (id: string) => void;
  onRetry: () => void;
  onSettings: () => void;
  onClose: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView?.({ block: 'center' }), []);

  return (
    <div class="sheet" ref={box} role="dialog" aria-label="Choose a model" onKeyDown={(e) => e.key === 'Escape' && props.onClose()}>
      <div class="sheet-title">Models from your GitHub account</div>
      {props.loading && !props.models.length && (
        <div style="padding: 10px; display: grid; gap: 8px"><div class="skeleton" /><div class="skeleton" style="width: 70%" /></div>
      )}
      {props.error && (
        <div class="result result-err" role="alert" style="margin: 4px">
          {props.error}
          <div class="row" style="margin-top: 6px">
            <button type="button" class="btn" onClick={props.onRetry}><RefreshIcon size={14} /> Retry</button>
            <button type="button" class="btn btn-ghost" onClick={props.onSettings}>Settings</button>
          </div>
        </div>
      )}
      <ul role="listbox" aria-label="Models" style="list-style:none;margin:0;padding:0">
        {props.models.map((m) => {
          const blocked = props.agent && !m.tools;
          return (
            <li key={m.id} role="presentation">
              <button
                type="button"
                class="sheet-item"
                role="option"
                aria-selected={m.id === props.selectedId}
                disabled={blocked}
                onClick={() => props.onSelect(m.id)}
              >
                <span class="si-main">
                  <span>{m.name}</span>
                  <span class="si-sub">
                    {[m.vendor, m.id, m.id === props.defaultId ? 'Default' : '', m.preview ? 'Preview' : '', blocked ? 'No tool support, Ask mode only' : !m.tools ? 'Ask mode only' : ''].filter(Boolean).join(' · ')}
                  </span>
                  {m.note && <span class="si-sub" style="color: var(--warn)">{m.note}</span>}
                </span>
                {m.id === props.selectedId && <span class="check"><CheckIcon size={16} /></span>}
              </button>
            </li>
          );
        })}
      </ul>
      <div class="picker-foot">
        <button type="button" class="btn btn-ghost" onClick={props.onSettings}>Change default in Settings</button>
        <span class="spacer" />
        <button type="button" class="btn" onClick={props.onClose}>Done</button>
      </div>
    </div>
  );
}
