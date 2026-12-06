/**
 * Tests for the /pages/contact action
 */
import {describe, it, expect, vi, beforeEach} from 'vitest';
import {action} from '~/routes/($locale).pages.contact';
import {DEFAULT_SHOP_FROM, DEFAULT_SHOP_TO} from '~/utils/shop-email.server';

// React Router's data() returns DataWithResponseInit; return a real Response for assertions.
vi.mock('react-router', async (importOriginal) => {
  const mod = await importOriginal<typeof import('react-router')>();
  return {
    ...mod,
    data: (d: any, init?: ResponseInit | number) => {
      const status =
        typeof init === 'number' ? init : (init as ResponseInit)?.status ?? 200;
      return new Response(JSON.stringify(d), {
        status,
        headers: {'Content-Type': 'application/json'},
      });
    },
  };
});

const VALID_FIELDS = {
  name: 'Ada Lovelace',
  email: 'Ada@Example.com',
  subject: 'Collaboration',
  message: 'Hello!\nWe would love to work together.',
};

async function run(
  fields: Record<string, string>,
  env: Record<string, string | undefined> = {RESEND_API_KEY: 're_test'},
  headers: Record<string, string> = {},
) {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) body.set(k, v);
  const res = (await action({
    request: new Request('https://shop.test/pages/contact', {method: 'POST', body, headers}),
    context: {env} as any,
    params: {},
  } as any)) as unknown as Response;
  return {status: res.status, json: (await res.json()) as {success?: boolean; error?: string}};
}

function mockResend(status = 200) {
  return vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(new Response('{}', {status}));
}

function sentBody(fetchSpy: ReturnType<typeof mockResend>) {
  return JSON.parse(String((fetchSpy.mock.calls[0][1] as RequestInit).body)) as Record<string, any>;
}

describe('contact page action', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('emails the shop with reply-to set to the sender', async () => {
    const fetchSpy = mockResend();
    const {status, json} = await run(VALID_FIELDS);

    expect(status).toBe(200);
    expect(json.success).toBe(true);
    const [url] = fetchSpy.mock.calls[0];
    expect(url).toBe('https://api.resend.com/emails');
    const body = sentBody(fetchSpy);
    expect(body.to).toEqual([DEFAULT_SHOP_TO]);
    expect(body.from).toBe(DEFAULT_SHOP_FROM);
    expect(body.reply_to).toBe('ada@example.com');
    expect(body.subject).toBe('Contact: Collaboration — Ada Lovelace');
    expect(body.text).toContain('We would love to work together.');
  });

  it('uses "No subject" when the subject is empty', async () => {
    const fetchSpy = mockResend();
    await run({...VALID_FIELDS, subject: ''});
    expect(sentBody(fetchSpy).subject).toBe('Contact: No subject — Ada Lovelace');
  });

  it('requires name, email and message', async () => {
    const fetchSpy = mockResend();
    const {status, json} = await run({...VALID_FIELDS, message: ' '});
    expect(status).toBe(400);
    expect(json.error).toMatch(/required/i);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('rejects an invalid email', async () => {
    const {status, json} = await run({...VALID_FIELDS, email: 'nope'});
    expect(status).toBe(400);
    expect(json.error).toMatch(/valid email/i);
  });

  it('reports a real error (not success) when the email cannot be sent', async () => {
    mockResend(403);
    const {status, json} = await run(VALID_FIELDS);
    expect(status).toBe(502);
    expect(json.success).toBeUndefined();
    expect(json.error).toContain(DEFAULT_SHOP_TO);
  });

  it('reports an error when RESEND_API_KEY is missing', async () => {
    const {status} = await run(VALID_FIELDS, {});
    expect(status).toBe(502);
  });

  it('rejects posts from another website', async () => {
    const fetchSpy = mockResend();
    const {status} = await run(VALID_FIELDS, undefined, {Origin: 'https://evil.example'});
    expect(status).toBe(403);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('silently accepts honeypot submissions without sending', async () => {
    const fetchSpy = mockResend();
    const {json} = await run({...VALID_FIELDS, website: 'spam.example'});
    expect(json.success).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('strips line breaks from the subject and escapes HTML in the message', async () => {
    const fetchSpy = mockResend();
    await run({...VALID_FIELDS, subject: 'Hi\r\nBcc: x@evil.example', message: '<b>hi</b>'});
    const body = sentBody(fetchSpy);
    expect(body.subject).not.toMatch(/[\r\n]/);
    expect(body.html).toContain('&lt;b&gt;hi&lt;/b&gt;');
  });
});
