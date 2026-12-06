import { z } from 'zod';

export class AuthError extends Error {}

const DEVICE_URL = 'https://github.com/login/device/code';
const TOKEN_URL = 'https://github.com/login/oauth/access_token';
const USER_URL = 'https://api.github.com/user';
const FLOW_KEY = 'deviceFlow';

// Only identifies the account; model access comes from the account's own Copilot subscription.
const SCOPE = 'read:user';

interface Flow {
  deviceCode: string;
  interval: number;
  expiresAt: number;
}

const DeviceResponse = z.object({
  device_code: z.string(),
  user_code: z.string(),
  verification_uri: z.string(),
  expires_in: z.number(),
  interval: z.number().optional(),
});

const form = (data: Record<string, string>) => new URLSearchParams(data).toString();

async function postForm(url: string, data: Record<string, string>, f: typeof fetch): Promise<{ status: number; json: unknown }> {
  let res: Response;
  try {
    res = await f(url, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form(data),
    });
  } catch {
    throw new AuthError('Could not reach GitHub. Check your connection.');
  }
  return { status: res.status, json: await res.json().catch(() => null) };
}

export interface StartResult {
  userCode: string;
  verificationUri: string;
  interval: number;
  expiresIn: number;
}

// Step 1 of the device flow: the user opens the verification page and types the code there.
export async function startDeviceFlow(clientId: string, f: typeof fetch = fetch): Promise<StartResult> {
  if (!clientId.trim()) throw new AuthError('Enter the Client ID of your GitHub OAuth app first.');
  const { status, json } = await postForm(DEVICE_URL, { client_id: clientId.trim(), scope: SCOPE }, f);
  const parsed = DeviceResponse.safeParse(json);
  if (!parsed.success) {
    const err = (json as { error?: string } | null)?.error;
    if (err === 'device_flow_disabled') throw new AuthError('Device Flow is turned off for that OAuth app. Enable it in the app settings on GitHub.');
    if (status === 404 || err === 'incorrect_client_credentials') throw new AuthError('GitHub did not recognise that Client ID. Check it and try again.');
    throw new AuthError(`GitHub could not start sign-in${err ? ` (${err})` : ''}.`);
  }
  const d = parsed.data;
  const flow: Flow = { deviceCode: d.device_code, interval: d.interval ?? 5, expiresAt: Date.now() + d.expires_in * 1000 };
  await chrome.storage.session.set({ [FLOW_KEY]: flow });
  return { userCode: d.user_code, verificationUri: d.verification_uri, interval: flow.interval, expiresIn: d.expires_in };
}

export type PollResult =
  | { status: 'pending' }
  | { status: 'slow_down'; interval: number }
  | { status: 'success'; token: string; user: string }
  | { status: 'expired' }
  | { status: 'denied' }
  | { status: 'error'; message: string };

export async function fetchLogin(token: string, f: typeof fetch = fetch): Promise<string> {
  try {
    const res = await f(USER_URL, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' } });
    const login = ((await res.json().catch(() => null)) as { login?: unknown } | null)?.login;
    return typeof login === 'string' ? login.slice(0, 100) : '';
  } catch {
    return '';
  }
}

// Step 2: asked repeatedly by the panel at the interval GitHub specified.
export async function pollDeviceFlow(clientId: string, f: typeof fetch = fetch): Promise<PollResult> {
  const flow = (await chrome.storage.session.get(FLOW_KEY))[FLOW_KEY] as Flow | undefined;
  if (!flow || Date.now() > flow.expiresAt) return { status: 'expired' };

  const { json } = await postForm(
    TOKEN_URL,
    { client_id: clientId.trim(), device_code: flow.deviceCode, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' },
    f,
  );
  const body = (json ?? {}) as { access_token?: unknown; error?: string; interval?: number };
  if (typeof body.access_token === 'string') {
    await chrome.storage.session.remove(FLOW_KEY);
    return { status: 'success', token: body.access_token, user: await fetchLogin(body.access_token, f) };
  }
  switch (body.error) {
    case 'authorization_pending':
      return { status: 'pending' };
    case 'slow_down': {
      const interval = (body.interval ?? flow.interval) + 5;
      await chrome.storage.session.set({ [FLOW_KEY]: { ...flow, interval } });
      return { status: 'slow_down', interval };
    }
    case 'expired_token':
      return { status: 'expired' };
    case 'access_denied':
      return { status: 'denied' };
    default:
      return { status: 'error', message: `GitHub sign-in failed${body.error ? ` (${body.error})` : ''}.` };
  }
}
