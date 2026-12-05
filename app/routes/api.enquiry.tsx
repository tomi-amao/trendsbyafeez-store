/**
 * Product enquiry resource route — /api/enquiry
 *
 * Used by the Enquire form on products tagged `enquire`. Each enquiry:
 *   1. creates a Shopify draft order (tag `enquiry`) holding the product,
 *      customer email and message — set a price and "Send invoice" from
 *      Shopify admin to turn it into an order;
 *   2. emails the shop via Resend (https://resend.com), with Reply-To set to
 *      the customer and a link to the draft order.
 * The customer sees success if either step works; failures are logged.
 *
 * Safeguards: the product is looked up in Shopify (it must exist, be tagged
 * `enquire`, and own the submitted variant) and its title comes from Shopify,
 * never the form; cross-site posts are rejected; one-line fields are stripped
 * of line breaks; a honeypot field drops simple bots.
 *
 * Environment variables (set in Oxygen / .env):
 *   RESEND_API_KEY        — Resend → API Keys (email step).
 *   ENQUIRY_FROM_EMAIL    — sender on a domain verified in Resend.
 *                           Default: "TRENDSBYAFEEZ <enquiries@trendsbyafeez.com>"
 *   ENQUIRY_TO_EMAIL      — where enquiries go. Default: info@trendsbyafeez.com
 *   SHOPIFY_CLIENT_ID / SHOPIFY_CLIENT_SECRET / PUBLIC_STORE_DOMAIN
 *                         — existing Admin API app (draft order step); the app
 *                           needs the `write_draft_orders` scope.
 */
import {data} from 'react-router';
import {isEnquireProduct} from '~/lib/enquire';
import type {ActionFunctionArgs} from 'react-router';
import {getAdminAccessToken} from '~/utils/shopify-admin.server';
import {
  createEnquiryDraftOrder,
  type EnquiryDraftResult,
} from '~/utils/shopify-draft-orders.server';

export const DEFAULT_ENQUIRY_TO = 'info@trendsbyafeez.com';
export const DEFAULT_ENQUIRY_FROM = 'TRENDSBYAFEEZ <enquiries@trendsbyafeez.com>';

const FALLBACK_ERROR = `Sorry, we couldn't send your enquiry. Please email us at ${DEFAULT_ENQUIRY_TO}.`;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HANDLE_RE = /^[a-z0-9][a-z0-9-]*$/i;
const VARIANT_ID_RE = /^gid:\/\/shopify\/ProductVariant\/\d+$/;

const LIMITS = {name: 120, email: 200, phone: 40, message: 4000, product: 200};

const ENQUIRY_PRODUCT_QUERY = `#graphql
  query EnquiryProduct($handle: String!, $country: CountryCode, $language: LanguageCode)
  @inContext(country: $country, language: $language) {
    product(handle: $handle) {
      id
      handle
      title
      tags
      variants(first: 100) {
        nodes {
          id
          title
        }
      }
    }
  }
` as const;

type EnquiryProduct = {
  handle: string;
  title: string;
  tags: string[];
  variants: {nodes: Array<{id: string; title: string}>};
};

type EnquiryResult = {success: boolean; error?: string};
type Env = Record<string, string | undefined>;

type Enquiry = {
  name: string;
  email: string;
  phone: string;
  message: string;
  productTitle: string;
  productLabel: string;
  productUrl: string;
  variantId: string;
};

/** Multi-line field (the message): trimmed and length-limited. */
function field(formData: FormData, key: string, max: number) {
  return String(formData.get(key) ?? '').trim().slice(0, max);
}

/** One-line field: line breaks collapsed so they can't distort the email subject or headers. */
function singleLine(formData: FormData, key: string, max: number) {
  return String(formData.get(key) ?? '')
    .replace(/[\r\n\t\u2028\u2029]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, max);
}

/** True when the browser says this POST came from another website. */
export function isCrossSiteRequest(request: Request): boolean {
  if (request.headers.get('Sec-Fetch-Site') === 'cross-site') return true;
  const origin = request.headers.get('Origin');
  if (!origin) return false;
  try {
    return new URL(origin).host !== new URL(request.url).host;
  } catch {
    return true;
  }
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function action({request, context}: ActionFunctionArgs) {
  if (request.method !== 'POST') {
    return data<EnquiryResult>({success: false, error: 'Method not allowed'}, {status: 405});
  }

  if (isCrossSiteRequest(request)) {
    return data<EnquiryResult>({success: false, error: FALLBACK_ERROR}, {status: 403});
  }

  const formData = await request.formData();

  // Honeypot: real visitors never see or fill this field. Pretend it worked.
  if (String(formData.get('website') ?? '').trim()) {
    return data<EnquiryResult>({success: true});
  }

  const name = singleLine(formData, 'name', LIMITS.name);
  const email = singleLine(formData, 'email', LIMITS.email).toLowerCase();
  const phone = singleLine(formData, 'phone', LIMITS.phone);
  const message = field(formData, 'message', LIMITS.message);
  const productHandle = singleLine(formData, 'productHandle', LIMITS.product);
  const variantId = singleLine(formData, 'variantId', LIMITS.product);

  if (!name || !email || !message) {
    return data<EnquiryResult>(
      {success: false, error: 'Please add your name, email and a message.'},
      {status: 400},
    );
  }
  if (!EMAIL_RE.test(email)) {
    return data<EnquiryResult>(
      {success: false, error: 'Please enter a valid email address.'},
      {status: 400},
    );
  }
  if (!HANDLE_RE.test(productHandle) || (variantId && !VARIANT_ID_RE.test(variantId))) {
    return data<EnquiryResult>({success: false, error: FALLBACK_ERROR}, {status: 400});
  }

  // Look the product up in Shopify rather than trusting the form: it must be
  // published, tagged `enquire`, and own the submitted variant.
  let product: EnquiryProduct | null = null;
  try {
    const result = (await (context as any).storefront.query(ENQUIRY_PRODUCT_QUERY, {
      variables: {handle: productHandle},
      cache: (context as any).storefront.CacheNone(),
    })) as {product: EnquiryProduct | null};
    product = result.product;
  } catch (error) {
    console.error('[enquiry] Product lookup failed', error);
    return data<EnquiryResult>({success: false, error: FALLBACK_ERROR}, {status: 502});
  }

  if (!product || !isEnquireProduct(product.tags)) {
    console.error('[enquiry] Rejected: not an enquire product', productHandle);
    return data<EnquiryResult>({success: false, error: FALLBACK_ERROR}, {status: 400});
  }

  const variants = product.variants.nodes;
  const variant = variantId
    ? variants.find((v) => v.id === variantId)
    : variants.length === 1
      ? variants[0]
      : undefined;
  if (variantId && !variant) {
    console.error('[enquiry] Rejected: variant does not belong to product', productHandle);
    return data<EnquiryResult>({success: false, error: FALLBACK_ERROR}, {status: 400});
  }

  const variantTitle =
    variant && variant.title !== 'Default Title' ? variant.title : '';

  const env = ((context as any).env ?? {}) as Env;
  const enquiry: Enquiry = {
    name,
    email,
    phone,
    message,
    productTitle: product.title,
    productLabel: variantTitle ? `${product.title} (${variantTitle})` : product.title,
    productUrl: `${new URL(request.url).origin}/products/${product.handle}`,
    variantId: variant?.id ?? '',
  };

  // 1. Draft order first, so the email can link to it.
  const draft = await createDraft(env, enquiry);
  // 2. Email the shop.
  const emailed = await sendEnquiryEmail(env, enquiry, draft);

  if (!draft && !emailed) {
    return data<EnquiryResult>({success: false, error: FALLBACK_ERROR}, {status: 502});
  }
  return data<EnquiryResult>({success: true});
}

async function createDraft(env: Env, enquiry: Enquiry): Promise<EnquiryDraftResult | null> {
  const {SHOPIFY_CLIENT_ID, SHOPIFY_CLIENT_SECRET, PUBLIC_STORE_DOMAIN} = env;
  if (!SHOPIFY_CLIENT_ID || !SHOPIFY_CLIENT_SECRET || !PUBLIC_STORE_DOMAIN) {
    console.error('[enquiry] Shopify Admin credentials not set — draft order skipped');
    return null;
  }
  if (!enquiry.variantId) {
    console.error('[enquiry] No valid variant ID — draft order skipped');
    return null;
  }

  try {
    const token = await getAdminAccessToken(
      PUBLIC_STORE_DOMAIN,
      SHOPIFY_CLIENT_ID,
      SHOPIFY_CLIENT_SECRET,
    );
    return await createEnquiryDraftOrder(PUBLIC_STORE_DOMAIN, token, {
      variantId: enquiry.variantId,
      email: enquiry.email,
      name: enquiry.name,
      phone: enquiry.phone || undefined,
      message: enquiry.message,
      productUrl: enquiry.productUrl,
    });
  } catch (error) {
    console.error('[enquiry] Draft order creation failed', error);
    return null;
  }
}

async function sendEnquiryEmail(
  env: Env,
  enquiry: Enquiry,
  draft: EnquiryDraftResult | null,
): Promise<boolean> {
  const apiKey = env.RESEND_API_KEY;
  if (!apiKey) {
    console.error('[enquiry] RESEND_API_KEY is not set — email skipped');
    return false;
  }

  const details: Array<[string, string, string?]> = [
    ['Product', enquiry.productLabel],
    ['Link', enquiry.productUrl, enquiry.productUrl],
    ...(draft
      ? ([['Draft order', `${draft.name} — open in Shopify`, draft.adminUrl]] as Array<
          [string, string, string]
        >)
      : []),
    ['Name', enquiry.name],
    ['Email', enquiry.email],
    ...(enquiry.phone ? ([['Phone', enquiry.phone]] as Array<[string, string]>) : []),
  ];

  const text = [
    ...details.map(([label, value, href]) =>
      href && href !== value ? `${label}: ${value} (${href})` : `${label}: ${value}`,
    ),
    '',
    enquiry.message,
  ].join('\n');

  const html = `
    <div style="font-family:Helvetica,Arial,sans-serif;font-size:14px;color:#111;line-height:1.5">
      <p style="margin:0 0 16px;font-size:12px;letter-spacing:1px;text-transform:uppercase;color:#737373">New product enquiry</p>
      <table cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin-bottom:16px">
        ${details
          .map(
            ([label, value, href]) =>
              `<tr><td style="padding:4px 16px 4px 0;color:#737373">${label}</td><td style="padding:4px 0">${
                href ? `<a href="${escapeHtml(href)}">${escapeHtml(value)}</a>` : escapeHtml(value)
              }</td></tr>`,
          )
          .join('')}
      </table>
      <p style="margin:0;white-space:pre-wrap">${escapeHtml(enquiry.message)}</p>
    </div>`;

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: env.ENQUIRY_FROM_EMAIL || DEFAULT_ENQUIRY_FROM,
        to: [env.ENQUIRY_TO_EMAIL || DEFAULT_ENQUIRY_TO],
        reply_to: enquiry.email,
        subject: `Enquiry: ${enquiry.productLabel} — ${enquiry.name}${draft ? ` (${draft.name})` : ''}`,
        text,
        html,
      }),
    });

    if (!response.ok) {
      console.error(
        `[enquiry] Resend responded ${response.status}:`,
        await response.text().catch(() => ''),
      );
      return false;
    }
    return true;
  } catch (error) {
    console.error('[enquiry] Failed to reach Resend', error);
    return false;
  }
}
