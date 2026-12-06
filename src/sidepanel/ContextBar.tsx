import { useEffect, useState } from 'preact/hooks';
import type { AttachmentMeta } from '@/shared/attachments';
import type { ContextView, TabChip, TabListItem } from '@/shared/messages';
import { send } from './client';
import { FileIcon, XIcon } from './icons';

const FLAG_TEXT: Record<string, string> = {
  navigated: 'Navigated to another site',
  reloaded: 'Reloaded',
  discarded: 'Discarded',
  closed: 'Closed',
};

const safeIcon = (url?: string) => (url && /^(https?:|data:image\/)/.test(url) ? url : undefined);

export const formatSize = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

function TabChipView({ chip, onRemove }: { chip: TabChip; onRemove: () => void }) {
  const icon = safeIcon(chip.favicon);
  const flags = chip.flags.map((f) => FLAG_TEXT[f] ?? f);
  return (
    <li class={`chip${chip.blocked ? ' chip-blocked' : ''}`} title={chip.blocked ?? chip.url}>
      {icon && <img src={icon} alt="" width="14" height="14" />}
      <span class="chip-label">
        {chip.active && <span class="badge">Active</span>} {chip.title || chip.url}
      </span>
      {flags.map((f) => (
        <span class="badge badge-warn" key={f}>{f}</span>
      ))}
      {chip.blocked && <span class="badge badge-warn">Not readable</span>}
      <button type="button" class="chip-x" aria-label={`Remove tab ${chip.title || chip.url}`} onClick={onRemove}>
        <XIcon size={11} />
      </button>
    </li>
  );
}

function FileChipView({ file, onRemove }: { file: AttachmentMeta; onRemove: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <li class="chip chip-file">
      <button type="button" class="chip-main" aria-expanded={open} onClick={() => setOpen(!open)}>
        <FileIcon size={13} /> {file.name} <span class="muted">{file.kind} · {formatSize(file.size)} · {file.status}</span>
      </button>
      <button type="button" class="chip-x" aria-label={`Remove file ${file.name}`} onClick={onRemove}>
        <XIcon size={11} />
      </button>
      {open && <pre class="preview" aria-label={`Preview of ${file.name}`}>{file.preview}</pre>}
    </li>
  );
}

export function ContextChips(props: { view: ContextView; onView: (v: ContextView) => void; onToggleActive: (on: boolean) => void; onStatus: (s: string) => void }) {
  const { view, onView, onStatus } = props;

  async function removeTab(tabId: number) {
    const r = await send({ type: 'context.removeTab', tabId });
    if (r.ok) {
      onView(r.data);
      onStatus(r.data.notice ?? '');
      if (r.data.notice) props.onToggleActive(false);
    } else onStatus(r.error);
  }

  async function removeFile(id: string) {
    const r = await send({ type: 'attachment.remove', id });
    if (r.ok) onView(r.data);
    else onStatus(r.error);
  }

  if (!view.chips.length && !view.attachments.length) return null;
  return (
    <ul class="chips" aria-label="Context">
      {view.chips.map((c) => (
        <TabChipView key={c.tabId} chip={c} onRemove={() => void removeTab(c.tabId)} />
      ))}
      {view.attachments.map((f) => (
        <FileChipView key={f.id} file={f} onRemove={() => void removeFile(f.id)} />
      ))}
    </ul>
  );
}

export function TabPicker(props: {
  includeActive: boolean;
  onToggleActive: (on: boolean) => void;
  onView: (v: ContextView) => void;
  onStatus: (s: string) => void;
  onClose: () => void;
}) {
  const [tabs, setTabs] = useState<TabListItem[]>([]);

  async function load() {
    const r = await send({ type: 'tabs.list' });
    if (r.ok) setTabs(r.data.tabs);
  }
  useEffect(() => void load(), []);

  const apply = async (r: Awaited<ReturnType<typeof send<'context.addTabs'>>>) => {
    if (r.ok) {
      props.onView(r.data);
      props.onStatus(r.data.notice ?? '');
    } else props.onStatus(r.error);
    await load();
  };

  async function toggle(t: TabListItem) {
    await apply(t.included ? await send({ type: 'context.removeTab', tabId: t.tabId }) : await send({ type: 'context.addTabs', tabIds: [t.tabId] }));
  }

  async function addAll() {
    const ids = tabs.filter((t) => !t.blocked && !t.included).map((t) => t.tabId);
    if (ids.length) await apply(await send({ type: 'context.addTabs', tabIds: ids }));
  }

  return (
    <div class="picker" role="dialog" aria-label="Choose tabs" onKeyDown={(e) => e.key === 'Escape' && props.onClose()}>
      <div class="sheet-title">Tabs in this window</div>
      <ul>
        {tabs.map((t) => (
          <li key={t.tabId}>
            <label class={t.blocked ? 'muted' : ''} title={t.blocked ?? t.url}>
              <input type="checkbox" checked={t.included} disabled={!!t.blocked} onChange={() => void toggle(t)} />
              <span class="chip-label" style="max-width: 100%">{t.title || t.url}{t.active ? ' (active)' : ''}</span>
            </label>
            {t.blocked && <div class="reason">{t.blocked}</div>}
          </li>
        ))}
      </ul>
      <div class="picker-foot">
        <label class="inline" style="flex:1">
          <span class="switch">
            <input type="checkbox" checked={props.includeActive} onChange={(e) => props.onToggleActive(e.currentTarget.checked)} />
            <i />
          </span>
          Include active tab
        </label>
        <button type="button" class="btn" onClick={() => void addAll()}>Add all</button>
        <button type="button" class="btn btn-primary" onClick={props.onClose}>Done</button>
      </div>
    </div>
  );
}
