/**
 * Tests for /api/enquiry action
 */
import {describe, it, expect, vi, beforeEach} from 'vitest';
import {
  action,
  DEFAULT_ENQUIRY_FROM,
  DEFAULT_ENQUIRY_TO,
  isCrossSiteRequest,
} from '~/routes/api.enquiry';
import {getAdminAccessToken} from '~/utils/shopify-admin.server';
import {createEnquiryDraftOrder} from '~/utils/shopify-draft-orders.server';

vi.mock('~/utils/shopify-admin.server', () => ({
  getAdminAccessToken: vi.fn(async () => 'admin-token'),
}));
vi.mock('~/utils/shopify-draft-orders.server', () => ({
  createEnquiryDraftOrder: vi.fn(),
}));

const ADMIN_ENV = {
  SHOPIFY_CLIENT_ID: 'id',
  SHOPIFY_CLIENT_SECRET: 'secret',
  PUBLIC_STORE_DOMAIN: 'shop.myshopify.com',
};
const DRAFT = {
  id: 'gid://shopify/DraftOrder/1',
  name: '#D7',
  adminUrl: 'https://admin.shopify.com/store/shop/draft_orders/1',
};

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
  phone: '+44 7700 900000',
  message: 'Is this available in a large?',
  productHandle: 'crown-jacket',
  variantId: 'gid://shopify/ProductVariant/42',
};

/** What Shopify returns for the enquired product. */
const SHOPIFY_PRODUCT = {
  handle: 'crown-jacket',
  title: 'Crown Jacket',
  tags: ['Enquire'],
  variants: {
    nodes: [
      {id: 'gid://shopify/ProductVariant/41', title: 'M'},
      {id: 'gid://shopify/ProductVariant/42', title: 'L'},
    ],
  },
};

function makeRequest(
  method: string,
  fields: Record<string, string> = {},
  headers: Record<string, string> = {},
) {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) body.set(k, v);
  return new Request('https://shop.test/api/enquiry', {method, body, headers});
}

function makeStorefront(product: unknown = SHOPIFY_PRODUCT) {
  return {
    query: vi.fn(async () => ({product})),
    CacheNone: () => ({mode: 'no-store'}),
  };
}

async function run(
  fields: Record<string, string>,
  env: Record<string, string | undefined> = {RESEND_API_KEY: 're_test'},
  {
    storefront = makeStorefront(),
    headers = {},
  }: {storefront?: ReturnType<typeof makeStorefront>; headers?: Record<string, string>} = {},
) {
  const res = (await action({
    request: makeRequest('POST', fields, headers),
    context: {env, storefront} as any,
    params: {},
  } as any)) as unknown as Response;
  return {status: res.status, json: (await res.json()) as {success: boolean; error?: string}};
}

describe('api.enquiry action', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.mocked(createEnquiryDraftOrder).mockReset();
    vi.mocked(getAdminAccessToken).mockClear();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('rejects non-POST requests', async () => {
    const res = (await action({
      request: new Request('https://shop.test/api/enquiry', {method: 'GET'}),
      context: {env: {}} as any,
      params: {},
    } as any)) as unknown as Response;
    expect(res.status).toBe(405);
  });

  it('requires name, email and message', async () => {
    const {status, json} = await run({...VALID_FIELDS, message: '  '});
    expect(status).toBe(400);
    expect(json.success).toBe(false);
  });

  it('rejects an invalid email', async () => {
    const {status, json} = await run({...VALID_FIELDS, email: 'not-an-email'});
    expect(status).toBe(400);
    expect(json.error).toMatch(/valid email/i);
  });

  it('rejects a malformed product handle', async () => {
    const {status} = await run({...VALID_FIELDS, productHandle: '../admin'});
    expect(status).toBe(400);
  });

  // ── Server-side product verification ─────────────────────────────────

  it('rejects products that are not tagged enquire', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const {status} = await run(VALID_FIELDS, {RESEND_API_KEY: 're_test', ...ADMIN_ENV}, {
      storefront: makeStorefront({...SHOPIFY_PRODUCT, tags: ['SS27']}),
    });
    expect(status).toBe(400);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(createEnquiryDraftOrder).not.toHaveBeenCalled();
  });

  it('rejects unknown or unpublished products', async () => {
    const {status} = await run(VALID_FIELDS, undefined, {storefront: makeStorefront(null)});
    expect(status).toBe(400);
  });

  it('rejects a variant that belongs to a different product', async () => {
    const {status} = await run({...VALID_FIELDS, variantId: 'gid://shopify/ProductVariant/999'});
    expect(status).toBe(400);
  });

  it('uses the title and variant name from Shopify, ignoring the form', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('{}', {status: 200}));
    await run({...VALID_FIELDS, productTitle: 'FREE MONEY', variantTitle: 'click here'});
    const body = JSON.parse(String((fetchSpy.mock.calls[0][1] as RequestInit).body)) as Record<string, any>;
    expect(body.subject).toBe('Enquiry: Crown Jacket (L) — Ada Lovelace');
    expect(body.text).not.toContain('FREE MONEY');
  });

  it('uses the only variant when none is submitted for a single-variant product', async () => {
    vi.mocked(createEnquiryDraftOrder).mockResolvedValue(DRAFT);
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', {status: 200}));
    const single = {
      ...SHOPIFY_PRODUCT,
      variants: {nodes: [{id: 'gid://shopify/ProductVariant/7', title: 'Default Title'}]},
    };
    const {variantId: _omit, ...fields} = VALID_FIELDS;
    await run(fields, {RESEND_API_KEY: 're_test', ...ADMIN_ENV}, {storefront: makeStorefront(single)});
    expect(vi.mocked(createEnquiryDraftOrder).mock.calls[0][2].variantId).toBe(
      'gid://shopify/ProductVariant/7',
    );
  });

  it('fails safely when the product lookup errors', async () => {
    const storefront = makeStorefront();
    storefront.query.mockRejectedValue(new Error('timeout'));
    const {status, json} = await run(VALID_FIELDS, undefined, {storefront});
    expect(status).toBe(502);
    expect(json.error).toContain(DEFAULT_ENQUIRY_TO);
  });

  // ── Cross-site posts & one-line fields ───────────────────────────────

  it('rejects posts from another website', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const {status} = await run(VALID_FIELDS, undefined, {headers: {Origin: 'https://evil.example'}});
    expect(status).toBe(403);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('strips line breaks from one-line fields', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('{}', {status: 200}));
    await run({...VALID_FIELDS, name: 'Ada\r\nBcc: x@evil.example'});
    const body = JSON.parse(String((fetchSpy.mock.calls[0][1] as RequestInit).body)) as Record<string, any>;
    expect(body.subject).not.toMatch(/[\r\n]/);
    expect(body.subject).toContain('Ada Bcc: x@evil.example');
  });

  it('silently accepts honeypot submissions without sending', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const {status, json} = await run({...VALID_FIELDS, website: 'spam.example'});
    expect(status).toBe(200);
    expect(json.success).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('fails with the fallback email when neither Resend nor Shopify is configured', async () => {
    const {status, json} = await run(VALID_FIELDS, {});
    expect(status).toBe(502);
    expect(json.error).toContain(DEFAULT_ENQUIRY_TO);
  });

  it('creates a draft order and links it in the email', async () => {
    vi.mocked(createEnquiryDraftOrder).mockResolvedValue(DRAFT);
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('{}', {status: 200}));

    const {status, json} = await run(VALID_FIELDS, {RESEND_API_KEY: 're_test', ...ADMIN_ENV});

    expect(status).toBe(200);
    expect(json.success).toBe(true);
    expect(createEnquiryDraftOrder).toHaveBeenCalledWith('shop.myshopify.com', 'admin-token', {
      variantId: 'gid://shopify/ProductVariant/42',
      email: 'ada@example.com',
      name: 'Ada Lovelace',
      phone: '+44 7700 900000',
      message: 'Is this available in a large?',
      productUrl: 'https://shop.test/products/crown-jacket',
    });
    const body = JSON.parse(String((fetchSpy.mock.calls[0][1] as RequestInit).body)) as Record<string, any>;
    expect(body.subject).toContain('(#D7)');
    expect(body.html).toContain(DRAFT.adminUrl);
    expect(body.text).toContain(DRAFT.adminUrl);
  });

  it('succeeds with only the draft order when Resend is not configured', async () => {
    vi.mocked(createEnquiryDraftOrder).mockResolvedValue(DRAFT);
    const {status, json} = await run(VALID_FIELDS, ADMIN_ENV);
    expect(status).toBe(200);
    expect(json.success).toBe(true);
  });

  it('still emails when the draft order fails', async () => {
    vi.mocked(createEnquiryDraftOrder).mockRejectedValue(new Error('missing scope'));
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', {status: 200}));
    const {status, json} = await run(VALID_FIELDS, {RESEND_API_KEY: 're_test', ...ADMIN_ENV});
    expect(status).toBe(200);
    expect(json.success).toBe(true);
  });

  it('skips the draft order when the variant ID is not a Shopify variant', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', {status: 200}));
    await run({...VALID_FIELDS, variantId: 'gid://shopify/Customer/1'}, {RESEND_API_KEY: 're_test', ...ADMIN_ENV});
    expect(createEnquiryDraftOrder).not.toHaveBeenCalled();
  });

  it('sends the enquiry via Resend with reply-to set to the customer', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({id: '1'}), {status: 200}));

    const {status, json} = await run(VALID_FIELDS);

    expect(status).toBe(200);
    expect(json.success).toBe(true);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('https://api.resend.com/emails');
    expect((init as RequestInit).headers).toMatchObject({Authorization: 'Bearer re_test'});
    const body = JSON.parse(String((init as RequestInit).body)) as Record<string, any>;
    expect(body.to).toEqual([DEFAULT_ENQUIRY_TO]);
    expect(body.from).toBe(DEFAULT_ENQUIRY_FROM);
    expect(body.reply_to).toBe('ada@example.com');
    expect(body.subject).toBe('Enquiry: Crown Jacket (L) — Ada Lovelace');
    expect(body.text).toContain('https://shop.test/products/crown-jacket');
    expect(body.text).toContain('Phone: +44 7700 900000');
  });

  it('uses ENQUIRY_TO_EMAIL / ENQUIRY_FROM_EMAIL overrides and escapes HTML', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('{}', {status: 200}));

    await run(
      {...VALID_FIELDS, message: '<script>alert(1)</script>'},
      {
        RESEND_API_KEY: 're_test',
        ENQUIRY_TO_EMAIL: 'sales@example.com',
        ENQUIRY_FROM_EMAIL: 'Shop <hi@example.com>',
      },
    );

    const body = JSON.parse(String((fetchSpy.mock.calls[0][1] as RequestInit).body)) as Record<string, any>;
    expect(body.to).toEqual(['sales@example.com']);
    expect(body.from).toBe('Shop <hi@example.com>');
    expect(body.html).not.toContain('<script>');
    expect(body.html).toContain('&lt;script&gt;');
  });

  it('returns 502 when Resend rejects the request', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('bad', {status: 422}));
    const {status, json} = await run(VALID_FIELDS);
    expect(status).toBe(502);
    expect(json.success).toBe(false);
  });

  it('returns 502 on network errors', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    const {status} = await run(VALID_FIELDS);
    expect(status).toBe(502);
  });
});

describe('isCrossSiteRequest', () => {
  const req = (headers: Record<string, string>) =>
    new Request('https://shop.test/api/enquiry', {method: 'POST', headers});

  it('allows same-site posts and requests without an Origin', () => {
    expect(isCrossSiteRequest(req({Origin: 'https://shop.test'}))).toBe(false);
    expect(isCrossSiteRequest(req({}))).toBe(false);
    expect(isCrossSiteRequest(req({'Sec-Fetch-Site': 'same-origin'}))).toBe(false);
  });

  it('flags other origins, cross-site fetches and malformed origins', () => {
    expect(isCrossSiteRequest(req({Origin: 'https://evil.example'}))).toBe(true);
    expect(isCrossSiteRequest(req({'Sec-Fetch-Site': 'cross-site'}))).toBe(true);
    expect(isCrossSiteRequest(req({Origin: 'null'}))).toBe(true);
  });
});
