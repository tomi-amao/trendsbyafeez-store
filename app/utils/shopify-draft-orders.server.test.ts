import {describe, expect, it, vi, beforeEach} from 'vitest';
import {
  createEnquiryDraftOrder,
  draftOrderAdminUrl,
  ENQUIRY_DRAFT_TAG,
} from './shopify-draft-orders.server';

const INPUT = {
  variantId: 'gid://shopify/ProductVariant/42',
  email: 'ada@example.com',
  name: 'Ada Lovelace',
  phone: '+44 7700 900000',
  message: 'Is this available in a large?',
  productUrl: 'https://shop.test/products/crown-jacket',
};

function graphqlResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {status});
}

describe('draftOrderAdminUrl', () => {
  it('builds the Shopify admin link from the myshopify domain', () => {
    expect(draftOrderAdminUrl('1zvrcr-hh.myshopify.com', '123')).toBe(
      'https://admin.shopify.com/store/1zvrcr-hh/draft_orders/123',
    );
  });
});

describe('createEnquiryDraftOrder', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('creates a tagged draft with the variant, email and note', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      graphqlResponse({
        data: {
          draftOrderCreate: {
            draftOrder: {id: 'gid://shopify/DraftOrder/9', name: '#D9', legacyResourceId: '9'},
            userErrors: [],
          },
        },
      }),
    );

    const result = await createEnquiryDraftOrder('shop.myshopify.com', 'token', INPUT);

    expect(result).toEqual({
      id: 'gid://shopify/DraftOrder/9',
      name: '#D9',
      adminUrl: 'https://admin.shopify.com/store/shop/draft_orders/9',
    });
    const [url, init] = fetchSpy.mock.calls[0];
    expect(String(url)).toMatch(/^https:\/\/shop\.myshopify\.com\/admin\/api\/.+\/graphql\.json$/);
    expect((init as RequestInit).headers).toMatchObject({'X-Shopify-Access-Token': 'token'});
    const {variables} = JSON.parse(String((init as RequestInit).body)) as {
      variables: {input: Record<string, any>};
    };
    expect(variables.input.email).toBe('ada@example.com');
    expect(variables.input.tags).toEqual([ENQUIRY_DRAFT_TAG]);
    expect(variables.input.lineItems).toEqual([{variantId: INPUT.variantId, quantity: 1}]);
    expect(variables.input.note).toContain('Ada Lovelace');
    expect(variables.input.note).toContain('Phone: +44 7700 900000');
    expect(variables.input.note).toContain('Is this available in a large?');
  });

  it('throws on userErrors (e.g. missing write_draft_orders scope)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      graphqlResponse({
        data: {draftOrderCreate: {draftOrder: null, userErrors: [{field: null, message: 'Access denied'}]}},
      }),
    );
    await expect(createEnquiryDraftOrder('shop.myshopify.com', 'token', INPUT)).rejects.toThrow(
      /Access denied/,
    );
  });

  it('throws on top-level GraphQL errors and HTTP errors', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      graphqlResponse({errors: [{message: 'Throttled'}]}),
    );
    await expect(createEnquiryDraftOrder('shop.myshopify.com', 'token', INPUT)).rejects.toThrow(
      /Throttled/,
    );

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('nope', {status: 401}));
    await expect(createEnquiryDraftOrder('shop.myshopify.com', 'token', INPUT)).rejects.toThrow(
      /401/,
    );
  });
});
