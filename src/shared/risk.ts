import type { Risk } from './tasks';

export type ActionKind = 'click' | 'type' | 'select' | 'submit' | 'attach';

// Raw facts the content script reports about a target; classification happens here so it is
// shared, testable, and enforced by the worker rather than trusted from the page (FR-SAF-09).
export interface ElementFacts {
  tag: string;
  role: string;
  type?: string;
  label: string;
  href?: string;
  inForm: boolean;
  formMethod?: string;
  formHasPassword?: boolean;
  toggles?: boolean;
}

const IRREVERSIBLE =
  /\b(delete|remove|erase|destroy|buy|purchase|pay|checkout|place order|order now|confirm order|send|publish|post|tweet|transfer|withdraw|unsubscribe|deactivate|close account|cancel (my )?(subscription|order|account)|submit order|donate|book now|reserve|log ?out|sign ?out)\b/i;
const WRITE =
  /\b(save|add|update|apply|search|find|go|filter|sort|sign ?in|log ?in|login|subscribe|upload|create|submit|next|continue|done|ok|select|choose)\b/i;
const READ_UI = /\b(menu|open|close|show|hide|more|less|expand|collapse|previous|back|prev|next page|tab|details|view|read|cart|basket|bag|search|account|profile|wishlist|hamburger|toggle)\b/i;
const IRREVERSIBLE_PATH = /\/(delete|remove|checkout|pay|payment|purchase|order|logout|signout|unsubscribe)(\/|$|\?)/i;

// Defaults to the higher level when uncertain.
export function classifyElement(kind: ActionKind, f: ElementFacts): Risk {
  if (kind === 'type' || kind === 'select' || kind === 'attach') return 'write';

  const label = f.label;
  if (IRREVERSIBLE.test(label)) return 'irreversible';

  if (kind === 'submit') return f.formMethod === 'get' ? 'write' : submitRisk(label, f);

  const isLink = f.tag === 'a' || f.role === 'link';
  if (isLink) {
    if (f.href && /^(mailto|tel|sms):/i.test(f.href)) return 'write';
    if (f.href && IRREVERSIBLE_PATH.test(f.href)) return 'irreversible';
    return 'read';
  }
  if (f.toggles || f.tag === 'summary' || f.role === 'tab' || f.role === 'menuitem') return 'read';
  if (['checkbox', 'radio', 'switch'].includes(f.role)) return 'write';

  if (f.type === 'submit' || (f.tag === 'button' && f.inForm && (f.type === undefined || f.type === ''))) {
    return f.formMethod === 'get' ? 'write' : submitRisk(label, f);
  }
  if (READ_UI.test(label) && !WRITE.test(label)) return 'read';
  return 'write';
}

function submitRisk(label: string, f: ElementFacts): Risk {
  if (IRREVERSIBLE.test(label)) return 'irreversible';
  // A POST with a recognisable, reversible purpose (sign in, save, search) is a plain write.
  if (WRITE.test(label)) return 'write';
  return f.formHasPassword ? 'write' : 'irreversible';
}

export const RISK_ORDER: Record<Risk, number> = { read: 0, write: 1, irreversible: 2 };
export const maxRisk = (a: Risk, b: Risk): Risk => (RISK_ORDER[a] >= RISK_ORDER[b] ? a : b);

// Whether a destination the user never mentioned is being opened (FR-SAF-05 spirit): navigating to
// a host the user named is plain navigation, anything else is a write that needs approval.
export function userNamedHost(host: string, userText: string): boolean {
  const h = host.toLowerCase().replace(/^www\./, '');
  const text = userText.toLowerCase();
  if (text.includes(h)) return true;
  const labels = h.split('.');
  const base = labels.length >= 2 ? labels[labels.length - 2]! : h;
  return base.length >= 4 && text.includes(base);
}
