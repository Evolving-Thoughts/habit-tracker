import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FcmTransport } from './fcm.transport';

const dir = mkdtempSync(join(tmpdir(), 'fcm-'));
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const accountFile = join(dir, 'account.json');
writeFileSync(
  accountFile,
  JSON.stringify({
    project_id: 'habit-test',
    client_email: 'wake@habit-test.iam.gserviceaccount.com',
    private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
  }),
);

type Call = { url: string; init: RequestInit };

describe('FcmTransport', () => {
  const original = process.env.FCM_SERVICE_ACCOUNT_FILE;
  let calls: Call[];
  let messageStatus: number;
  let messageBody: string;

  beforeEach(() => {
    calls = [];
    messageStatus = 200;
    messageBody = '{}';
    jest.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = input instanceof Request ? input.url : input.toString();
      calls.push({ url, init: init ?? {} });
      if (url.includes('oauth2'))
        return Promise.resolve(
          new Response(
            JSON.stringify({ access_token: 'access', expires_in: 3600 }),
          ),
        );
      return Promise.resolve(
        new Response(messageBody, { status: messageStatus }),
      );
    });
  });
  afterEach(() => {
    jest.restoreAllMocks();
    process.env.FCM_SERVICE_ACCOUNT_FILE = original;
  });

  const transport = () => {
    process.env.FCM_SERVICE_ACCOUNT_FILE = accountFile;
    return new FcmTransport();
  };

  it('sends nothing without a service account', async () => {
    delete process.env.FCM_SERVICE_ACCOUNT_FILE;
    const fcm = new FcmTransport();
    expect(fcm.configured).toBe(false);
    expect(await fcm.send('token')).toBe('failed');
    expect(calls).toHaveLength(0);
  });

  it('refuses an unreadable account without echoing it', () => {
    const bad = join(dir, 'bad.json');
    writeFileSync(bad, '{"private_key":"secret-material"}');
    process.env.FCM_SERVICE_ACCOUNT_FILE = bad;
    expect(() => new FcmTransport()).toThrow(/No key contents/);
    expect(() => new FcmTransport()).not.toThrow(/secret-material/);
  });

  it('sends only "changed", and buys access once for several wake-ups', async () => {
    const fcm = transport();
    expect(await fcm.send('phone')).toBe('sent');
    expect(await fcm.send('phone')).toBe('sent');
    expect(calls.filter((call) => call.url.includes('oauth2'))).toHaveLength(1);
    const sent = calls.find((call) => call.url.includes('messages:send'))!;
    expect(sent.url).toBe(
      'https://fcm.googleapis.com/v1/projects/habit-test/messages:send',
    );
    expect(JSON.parse(sent.init.body as string)).toEqual({
      message: {
        token: 'phone',
        data: { type: 'changed' },
        android: { priority: 'HIGH', ttl: '900s', collapse_key: 'changed' },
      },
    });
  });

  it('tells a dead token from a passing failure', async () => {
    const fcm = transport();
    messageStatus = 404;
    expect(await fcm.send('phone')).toBe('gone');
    messageStatus = 400;
    messageBody = '{"error":{"details":[{"errorCode":"UNREGISTERED"}]}}';
    expect(await fcm.send('phone')).toBe('gone');
    messageStatus = 503;
    messageBody = '{}';
    expect(await fcm.send('phone')).toBe('failed');
    jest.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('offline'));
    expect(await fcm.send('phone')).toBe('failed');
  });
});
