export type Includable = { ok: true } | { ok: false; reason: string };

function globToRegExp(glob: string): RegExp {
  const escaped = glob.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${escaped}$`, 'i');
}

export function matchesDenylist(host: string, denylist: string[]): string | null {
  const h = host.toLowerCase();
  for (const raw of denylist) {
    const entry = raw.trim().toLowerCase();
    if (!entry) continue;
    if (entry.includes('*')) {
      if (globToRegExp(entry).test(h)) return raw;
    } else if (h === entry || h.endsWith(`.${entry}`)) {
      return raw;
    }
  }
  return null;
}

// FR-TAB-09 and FR-SAF-06: enforced when a tab is included and again on every read.
export function checkIncludable(
  tab: { url?: string; incognito: boolean },
  opts: { denylist: string[]; allowIncognito: boolean },
): Includable {
  if (tab.incognito && !opts.allowIncognito) {
    return { ok: false, reason: 'Incognito tabs are excluded. Allow incognito access in settings to include them.' };
  }
  let url: URL;
  try {
    url = new URL(tab.url ?? '');
  } catch {
    return { ok: false, reason: 'This tab has no readable address yet.' };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { ok: false, reason: 'Browser and local pages cannot be read.' };
  }
  if (url.hostname === 'chromewebstore.google.com' || url.hostname === 'chrome.google.com') {
    return { ok: false, reason: 'The Chrome Web Store cannot be read.' };
  }
  const hit = matchesDenylist(url.hostname, opts.denylist);
  if (hit) return { ok: false, reason: `Blocked by the sensitive-site list (${hit}). Edit the list in settings.` };
  return { ok: true };
}
