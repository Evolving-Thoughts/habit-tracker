import { Injectable, Logger } from '@nestjs/common';
import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';

/** What sending one wake-up came to. `gone`: the token is dead, forget it. */
export type WakeResult = 'sent' | 'gone' | 'failed';

type ServiceAccount = {
  projectId: string;
  clientEmail: string;
  privateKey: string;
};

/** Google's OAuth answer, kept until shortly before it runs out. */
type Access =
  | { state: 'none' }
  | { state: 'fetching'; pending: Promise<string> }
  | { state: 'valid'; token: string; expiresAt: number };

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const TIMEOUT_MS = 5_000;
/** Renewed this long before Google says it runs out. */
const ACCESS_MARGIN_MS = 60_000;
/** A wake-up older than this is not worth delivering: the phone's own 15-minute pass catches up. */
export const WAKE_TTL_S = 900;

function readAccount(path: string): ServiceAccount {
  const json = JSON.parse(readFileSync(path, 'utf8')) as Record<
    string,
    unknown
  >;
  const projectId = json.project_id;
  const clientEmail = json.client_email;
  const privateKey = json.private_key;
  if (
    typeof projectId !== 'string' ||
    !/^[a-z0-9-]+$/.test(projectId) ||
    typeof clientEmail !== 'string' ||
    typeof privateKey !== 'string'
  )
    throw new Error();
  return { projectId, clientEmail, privateKey };
}

/**
 * Firebase Cloud Messaging's HTTP v1 API with a service account
 * (`FCM_SERVICE_ACCOUNT_FILE`), without the Firebase SDK: a signed JWT
 * buys an hour of access, each wake-up is one POST. Without the file
 * nothing is sent and the phones keep their 15-minute pass.
 */
@Injectable()
export class FcmTransport {
  private readonly logger = new Logger(FcmTransport.name);
  private readonly account: ServiceAccount | null;
  private access: Access = { state: 'none' };

  constructor() {
    const path = process.env.FCM_SERVICE_ACCOUNT_FILE;
    if (!path) {
      this.account = null;
      return;
    }
    try {
      this.account = readAccount(path);
    } catch {
      throw new Error(
        'FCM_SERVICE_ACCOUNT_FILE is not a readable service account. No key contents were logged.',
      );
    }
  }

  get configured(): boolean {
    return this.account !== null;
  }

  async send(token: string): Promise<WakeResult> {
    const account = this.account;
    if (!account) return 'failed';
    try {
      const access = await this.accessToken(account);
      const response = await fetch(
        `https://fcm.googleapis.com/v1/projects/${account.projectId}/messages:send`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${access}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            message: {
              token,
              data: { type: 'changed' },
              android: {
                priority: 'HIGH',
                ttl: `${WAKE_TTL_S}s`,
                collapse_key: 'changed',
              },
            },
          }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        },
      );
      if (response.ok) return 'sent';
      if (response.status === 401) this.access = { state: 'none' };
      if (response.status === 404) return 'gone';
      if (response.status === 400 && (await unregistered(response)))
        return 'gone';
      return 'failed';
    } catch {
      // Network or Google down: the phone's own pass catches up.
      return 'failed';
    }
  }

  private accessToken(account: ServiceAccount): Promise<string> {
    const now = Date.now();
    const access = this.access;
    if (access.state === 'valid' && access.expiresAt - ACCESS_MARGIN_MS > now)
      return Promise.resolve(access.token);
    if (access.state === 'fetching') return access.pending;
    const pending = this.fetchAccess(account).then(
      ({ token, expiresAt }) => {
        this.access = { state: 'valid', token, expiresAt };
        return token;
      },
      (error: unknown) => {
        this.access = { state: 'none' };
        this.logger.warn('Could not get an FCM access token.');
        throw error;
      },
    );
    this.access = { state: 'fetching', pending };
    return pending;
  }

  private async fetchAccess(
    account: ServiceAccount,
  ): Promise<{ token: string; expiresAt: number }> {
    const issued = Math.floor(Date.now() / 1000);
    const encode = (value: object) =>
      Buffer.from(JSON.stringify(value)).toString('base64url');
    const unsigned = `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode({
      iss: account.clientEmail,
      scope: SCOPE,
      aud: TOKEN_URL,
      iat: issued,
      exp: issued + 3600,
    })}`;
    const signature = createSign('RSA-SHA256')
      .update(unsigned)
      .sign(account.privateKey, 'base64url');
    const response = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: `${unsigned}.${signature}`,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`token ${response.status}`);
    const body = (await response.json()) as {
      access_token?: unknown;
      expires_in?: unknown;
    };
    if (typeof body.access_token !== 'string') throw new Error('token shape');
    const seconds =
      typeof body.expires_in === 'number' ? body.expires_in : 3600;
    return { token: body.access_token, expiresAt: Date.now() + seconds * 1000 };
  }
}

/** FCM says 400 INVALID_ARGUMENT for a malformed token and UNREGISTERED in its details. */
async function unregistered(response: Response): Promise<boolean> {
  try {
    const text = await response.text();
    return text.includes('UNREGISTERED') || text.includes('registration token');
  } catch {
    return false;
  }
}
