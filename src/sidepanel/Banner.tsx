import { AlertIcon, CheckIcon, XIcon } from './icons';

export interface Notice {
  text: string;
  kind: 'error' | 'info';
}

// Errors and status messages live here, always visible above the composer and never hidden behind
// another panel. Errors stay until dismissed.
export function Banner({ notice, onDismiss, onSettings }: { notice: Notice; onDismiss: () => void; onSettings?: () => void }) {
  const needsSignIn = notice.kind === 'error' && /sign in|signed in|not signed|rejected your sign-in/i.test(notice.text);
  return (
    <div class={`banner banner-${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'}>
      <span class="b-icon">{notice.kind === 'error' ? <AlertIcon size={18} /> : <CheckIcon size={18} />}</span>
      <div class="b-body">
        <span>{notice.text}</span>
        {needsSignIn && onSettings && (
          <div>
            <button type="button" class="btn btn-primary" onClick={onSettings}>Open Settings</button>
          </div>
        )}
      </div>
      <button type="button" class="b-x icon-btn" style="width:24px;height:24px" aria-label="Dismiss" onClick={onDismiss}>
        <XIcon size={14} />
      </button>
    </div>
  );
}
