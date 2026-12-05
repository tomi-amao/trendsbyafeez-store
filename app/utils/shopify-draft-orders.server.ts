/**
 * Creates a Shopify draft order for a product enquiry — server-side only.
 *
 * The draft holds the enquired variant (quantity 1), the customer's email,
 * their message as the order note and an `enquiry` tag. From Shopify admin
 * you can set the price and "Send invoice" to turn the enquiry into an order.
 *
 * Requires the dev-dashboard app behind SHOPIFY_CLIENT_ID / SHOPIFY_CLIENT_SECRET
 * to have the `write_draft_orders` access scope.
 */

const ADMIN_API_VERSION = '2026-01';

export const ENQUIRY_DRAFT_TAG = 'enquiry';

export type EnquiryDraftInput = {
  variantId: string;
  email: string;
  name: string;
  phone?: string;
  message: string;
  productUrl: string;
};

export type EnquiryDraftResult = {
  id: string;
  /** e.g. "#D12" */
  name: string;
  /** Link to the draft in Shopify admin. */
  adminUrl: string;
};

// Admin API mutation: deliberately not tagged #graphql, so Storefront codegen skips it.
const DRAFT_ORDER_CREATE = `
  mutation EnquiryDraftOrderCreate($input: DraftOrderInput!) {
    draftOrderCreate(input: $input) {
      draftOrder {
        id
        name
        legacyResourceId
      }
      userErrors {
        field
        message
      }
    }
  }
`;

/** "1zvrcr-hh.myshopify.com" → https://admin.shopify.com/store/1zvrcr-hh/draft_orders/123 */
export function draftOrderAdminUrl(storeDomain: string, legacyResourceId: string) {
  const storeHandle = storeDomain.replace(/\.myshopify\.com$/i, '');
  return `https://admin.shopify.com/store/${storeHandle}/draft_orders/${legacyResourceId}`;
}

export async function createEnquiryDraftOrder(
  storeDomain: string,
  accessToken: string,
  input: EnquiryDraftInput,
): Promise<EnquiryDraftResult> {
  const note = [
    `Product enquiry from ${input.name}`,
    `Email: ${input.email}`,
    ...(input.phone ? [`Phone: ${input.phone}`] : []),
    `Product page: ${input.productUrl}`,
    '',
    input.message,
  ].join('\n');

  const res = await fetch(
    `https://${storeDomain}/admin/api/${ADMIN_API_VERSION}/graphql.json`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Access-Token': accessToken,
      },
      body: JSON.stringify({
        query: DRAFT_ORDER_CREATE,
        variables: {
          input: {
            email: input.email,
            note,
            tags: [ENQUIRY_DRAFT_TAG],
            lineItems: [{variantId: input.variantId, quantity: 1}],
            customAttributes: [
              {key: 'Enquiry name', value: input.name},
              ...(input.phone ? [{key: 'Enquiry phone', value: input.phone}] : []),
            ],
          },
        },
      }),
    },
  );

  if (!res.ok) {
    throw new Error(
      `[DraftOrder] Admin API HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`,
    );
  }

  const json = (await res.json()) as {
    data?: {
      draftOrderCreate?: {
        draftOrder: {id: string; name: string; legacyResourceId: string} | null;
        userErrors: Array<{field: string[] | null; message: string}>;
      };
    };
    errors?: Array<{message: string}>;
  };

  const payload = json.data?.draftOrderCreate;
  const problems = [
    ...(json.errors ?? []).map((e) => e.message),
    ...(payload?.userErrors ?? []).map((e) => e.message),
  ];
  if (!payload?.draftOrder || problems.length) {
    throw new Error(`[DraftOrder] draftOrderCreate failed: ${problems.join('; ') || 'no draft returned'}`);
  }

  const {id, name, legacyResourceId} = payload.draftOrder;
  return {id, name, adminUrl: draftOrderAdminUrl(storeDomain, legacyResourceId)};
}
