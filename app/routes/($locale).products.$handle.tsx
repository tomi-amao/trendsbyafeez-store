import {PRODUCT_MEDIA_FRAGMENT, getProductMedia} from '~/lib/media';
import {ProductMedia} from '~/components/ProductMedia';
import {redirect, useLoaderData, Await, Link} from 'react-router';
import type {Route} from './+types/products.$handle';
import {Suspense, useState, useRef, useCallback, useEffect} from 'react';
import {
  formatSizeValue,
  getSizeChart,
  sizeChartUnitLabel,
  type SizeUnit,
} from '~/lib/sizeCharts';
import {
  getSelectedProductOptions,
  Analytics,
  useOptimisticVariant,
  getProductOptions,
  getAdjacentAndFirstAvailableVariants,
  useSelectedOptionInUrlParam,
  Image,
  Money,
} from '@shopify/hydrogen';
import {ProductPrice} from '~/components/ProductPrice';
import {ProductForm} from '~/components/ProductForm';
import {isDuragProduct} from '~/lib/duragBundle';
import {getCollab} from '~/lib/collab';
import {ProductItem} from '~/components/ProductItem';
import {redirectIfHandleIsLocalized} from '~/lib/redirect';
import {PRICE_ON_REQUEST, isEnquireProduct, showPriceOnRequest} from '~/lib/enquire';
import type {RecommendedProductsQuery} from 'storefrontapi.generated';

type StoqPlanLike = {
  id?: string | number;
  enabled?: boolean | string | number | null;
  shopify_selling_plan_id?: string;
  shopify_selling_plan_group_id?: string | number;
  preorder_badge_text?: string;
  preorder_badge_background_color?: string;
  preorder_badge_text_color?: string;
  preorder_button_description?: string;
  preorder_button_text?: string;
  delivery_exact_time?: string;
  shipping_text?: string;
  billing_checkout_charge_type?: string;
  billing_checkout_charge_value?: string | number;
  billing_checkout_charge_percentage?: string | number;
};

type PreorderConfig = {
  isPreorder: boolean;
  sellingPlanId?: string;
  badgeText?: string;
  badgeBackgroundColor?: string;
  badgeTextColor?: string;
  description?: string;
  buttonText?: string;
  estimatedShipText?: string;
  depositPercentage?: number | null;
};

function parseJsonSafe(value: string | null | undefined): unknown {
  if (!value) return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function parseVariantPlanIds(value: string | null | undefined): string[] {
  if (!value) return [];

  const normalizeIdEntry = (entry: unknown): string | null => {
    if (entry == null) return null;

    if (typeof entry === 'string' || typeof entry === 'number') {
      const v = String(entry).trim();
      return v || null;
    }

    if (typeof entry === 'object') {
      const obj = entry as Record<string, unknown>;
      const candidate =
        obj.id ??
        obj.selling_plan_id ??
        obj.sellingPlanId ??
        obj.shopify_selling_plan_id ??
        obj.shopify_selling_plan_group_id ??
        obj.selling_plan_group_id;

      if (candidate == null) return null;
      const v = String(candidate).trim();
      return v || null;
    }

    return null;
  };

  const parsed = parseJsonSafe(value);
  if (Array.isArray(parsed)) {
    return parsed
      .map((v) => normalizeIdEntry(v))
      .filter((v): v is string => !!v);
  }

  if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    const candidate =
      obj.selling_plan_ids ??
      obj.sellingPlanIds ??
      obj.plan_ids ??
      obj.ids ??
      obj.id;

    if (Array.isArray(candidate)) {
      return candidate
        .map((v) => normalizeIdEntry(v))
        .filter((v): v is string => !!v);
    }
    if (candidate != null) {
      const normalized = normalizeIdEntry(candidate);
      return normalized ? [normalized] : [];
    }
  }

  if (typeof value === 'string' && value.includes(',')) {
    return value
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean);
  }

  return value ? [String(value)] : [];
}

function extractStoqPlans(raw: unknown): StoqPlanLike[] {
  if (!raw) return [];

  if (Array.isArray(raw)) {
    return raw.filter((p): p is StoqPlanLike => !!p && typeof p === 'object');
  }

  if (typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (Array.isArray(obj.selling_plans)) {
      return obj.selling_plans.filter(
        (p): p is StoqPlanLike => !!p && typeof p === 'object',
      );
    }
  }

  return [];
}

function toNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const n = Number.parseFloat(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function isEnabledFlag(value: unknown): boolean {
  if (value === true) return true;
  if (typeof value === 'number') return value === 1;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    return normalized === 'true' || normalized === '1' || normalized === 'yes';
  }
  return false;
}

function idTokens(raw: unknown): string[] {
  if (raw == null) return [];
  const value = String(raw).trim();
  if (!value) return [];

  const tokens = new Set<string>([value]);

  const sellingPlanMatch = value.match(/^gid:\/\/shopify\/SellingPlan\/(\d+)$/);
  if (sellingPlanMatch?.[1]) tokens.add(sellingPlanMatch[1]);

  const sellingPlanGroupMatch = value.match(/^gid:\/\/shopify\/SellingPlanGroup\/(\d+)$/);
  if (sellingPlanGroupMatch?.[1]) tokens.add(sellingPlanGroupMatch[1]);

  if (/^\d+$/.test(value)) {
    tokens.add(`gid://shopify/SellingPlan/${value}`);
    tokens.add(`gid://shopify/SellingPlanGroup/${value}`);
  }

  return [...tokens];
}

function planMatchTokens(plan: StoqPlanLike): string[] {
  return [
    ...idTokens(plan.id),
    ...idTokens(plan.shopify_selling_plan_id),
    ...idTokens(plan.shopify_selling_plan_group_id),
  ];
}

function variantNumericId(variantId: unknown): string | null {
  const value = String(variantId ?? '');
  const match = value.match(/ProductVariant\/(\d+)$/);
  return match?.[1] ?? null;
}

function planVariantIds(plan: StoqPlanLike): string[] {
  const raw = (plan as any)?.variant_ids;
  if (!Array.isArray(raw)) return [];
  return raw.map((id) => String(id)).filter(Boolean);
}

function toSellingPlanGid(raw: unknown): string | undefined {
  if (raw == null) return undefined;
  const value = String(raw).trim();
  if (!value) return undefined;

  if (/^gid:\/\/shopify\/SellingPlan\/\d+$/.test(value)) return value;
  if (/^\d+$/.test(value)) return `gid://shopify/SellingPlan/${value}`;

  return undefined;
}

function planIdToString(plan: StoqPlanLike): string {
  return plan?.id != null ? String(plan.id) : '';
}

function logPreorderDebug(
  product: any,
  stoqPlans: StoqPlanLike[],
  rawShopMetafieldValue: string | null | undefined,
) {
  const selectedVariant = product?.selectedOrFirstAvailableVariant;
  const selectedVariantPlanIds = parseVariantPlanIds(
    selectedVariant?.stoqSellingPlanIds?.value,
  );
  const selectedVariantAllocationIds = (
    (selectedVariant?.sellingPlanAllocations?.nodes ?? []) as any[]
  )
    .map((node) => node?.sellingPlan?.id)
    .filter(Boolean);

  const enabledPlans = stoqPlans
    .filter((plan) => isEnabledFlag(plan.enabled))
    .map((plan) => ({
      id: planIdToString(plan),
      enabledRaw: plan.enabled,
      enabledNormalized: isEnabledFlag(plan.enabled),
      shopifySellingPlanId: plan.shopify_selling_plan_id,
      shopifySellingPlanGroupId: plan.shopify_selling_plan_group_id,
      matchTokens: planMatchTokens(plan),
      preorderButtonText: plan.preorder_button_text,
    }));

  const variantsRaw = [
    selectedVariant,
    ...(((product?.adjacentVariants ?? []) as any[]) || []),
  ].filter(Boolean);

  const seenVariantIds = new Set<string>();
  const uniqueVariants = variantsRaw.filter((variant) => {
    const id = String(variant?.id ?? '');
    if (!id || seenVariantIds.has(id)) return false;
    seenVariantIds.add(id);
    return true;
  });

  const variantMatrix = uniqueVariants.map((variant) => {
    const variantPlanIds = parseVariantPlanIds(variant?.stoqSellingPlanIds?.value);
    const variantTokenSet = new Set(
      variantPlanIds.flatMap((id) => idTokens(id)),
    );
    const matchingPlans = stoqPlans
      .filter((plan) => planMatchTokens(plan).some((token) => variantTokenSet.has(token)))
      .map((plan) => ({
        id: planIdToString(plan),
        enabledRaw: plan.enabled,
        enabled: isEnabledFlag(plan.enabled),
        shopifySellingPlanId: plan.shopify_selling_plan_id,
        shopifySellingPlanGroupId: plan.shopify_selling_plan_group_id,
        matchTokens: planMatchTokens(plan),
      }));

    const allocationIds = ((variant?.sellingPlanAllocations?.nodes ?? []) as any[])
      .map((node) => node?.sellingPlan?.id)
      .filter(Boolean);

    return {
      variantId: variant?.id,
      title: variant?.title,
      availableForSale: variant?.availableForSale,
      stoqSellingPlanIdsRaw: variant?.stoqSellingPlanIds?.value ?? null,
      stoqSellingPlanIds: variantPlanIds,
      stoqSellingPlanIdTokens: [...variantTokenSet],
      matchingPlans,
      allocationSellingPlanIds: allocationIds,
    };
  });

  const selectedPreorderConfig = getVariantPreorderConfig(selectedVariant, stoqPlans);

  console.log('[STOQ preorder debug] Product evaluation', {
    productHandle: product?.handle,
    productId: product?.id,
    shopMetafieldPresent: !!rawShopMetafieldValue,
    shopMetafieldValuePreview: rawShopMetafieldValue?.slice(0, 260) ?? null,
    stoqPlanCount: stoqPlans.length,
    enabledPlans,
    selectedVariant: {
      id: selectedVariant?.id,
      title: selectedVariant?.title,
      availableForSale: selectedVariant?.availableForSale,
      stoqSellingPlanIdsRaw: selectedVariant?.stoqSellingPlanIds?.value ?? null,
      stoqSellingPlanIds: selectedVariantPlanIds,
      allocationSellingPlanIds: selectedVariantAllocationIds,
    },
    selectedVariantPreorderConfig: selectedPreorderConfig,
    variants: variantMatrix,
  });
}

function getVariantPreorderConfig(
  selectedVariant: any,
  stoqPlans: StoqPlanLike[],
): PreorderConfig {
  if (!selectedVariant) return {isPreorder: false};

  const variantPlanIds = parseVariantPlanIds(
    selectedVariant?.stoqSellingPlanIds?.value,
  );

  const variantTokenSet = new Set(
    variantPlanIds.flatMap((id) => idTokens(id)),
  );

  const selectedVariantNumericId = variantNumericId(selectedVariant?.id);
  const allocationTokenSet = new Set(
    ((selectedVariant?.sellingPlanAllocations?.nodes ?? []) as any[])
      .flatMap((node) => idTokens(node?.sellingPlan?.id))
      .filter(Boolean),
  );

  const matchedEnabledPlan = stoqPlans.find((plan) => {
    if (!isEnabledFlag(plan.enabled)) return false;

    const tokens = planMatchTokens(plan);

    // Primary matching path: variant metafield selling_plan_ids
    if (tokens.some((token) => variantTokenSet.has(token))) return true;

    // STOQ fallback path: plan.variant_ids contains this variant id
    const stoqVariantIds = planVariantIds(plan);
    if (
      selectedVariantNumericId &&
      stoqVariantIds.includes(selectedVariantNumericId)
    ) {
      return true;
    }

    // Shopify fallback path: selected variant has a selling plan allocation matching this plan
    if (tokens.some((token) => allocationTokenSet.has(token))) return true;

    return false;
  });

  if (!matchedEnabledPlan) return {isPreorder: false};

  const allocationSellingPlanId = selectedVariant?.sellingPlanAllocations?.nodes?.[0]?.sellingPlan?.id as
    | string
    | undefined;
  const sellingPlanId =
    toSellingPlanGid(matchedEnabledPlan.shopify_selling_plan_id) ||
    allocationSellingPlanId;

  const depositPercentage =
    matchedEnabledPlan.billing_checkout_charge_type === 'percentage'
      ? toNumber(
          matchedEnabledPlan.billing_checkout_charge_percentage ??
            matchedEnabledPlan.billing_checkout_charge_value,
        )
      : null;

  return {
    isPreorder: true,
    sellingPlanId,
    badgeText: matchedEnabledPlan.preorder_badge_text,
    badgeBackgroundColor: matchedEnabledPlan.preorder_badge_background_color,
    badgeTextColor: matchedEnabledPlan.preorder_badge_text_color,
    description: matchedEnabledPlan.preorder_button_description,
    buttonText: matchedEnabledPlan.preorder_button_text,
    estimatedShipText:
      matchedEnabledPlan.delivery_exact_time || matchedEnabledPlan.shipping_text,
    depositPercentage,
  };
}

export const meta: Route.MetaFunction = ({
  data,
}: {
  data?: {product?: {title?: string | null; handle?: string | null}};
}) => {
  return [
    {title: `TRENDSBYAFEEZ | ${data?.product?.title ?? ''}`},
    {rel: 'canonical', href: `/products/${data?.product?.handle ?? ''}`},
  ];
};

export async function loader(args: Route.LoaderArgs) {
  const deferredData = loadDeferredData(args);
  const criticalData = await loadCriticalData(args);
  return {...deferredData, ...criticalData};
}

async function loadCriticalData({context, params, request}: Route.LoaderArgs) {
  const {handle} = params;
  const {storefront} = context;
  const env = (context as any).env as Record<string, string | undefined>;

  if (!handle) {
    throw new Error('Expected product handle to be defined');
  }

  const [{product, shop}] = await Promise.all([
    storefront.query(PRODUCT_QUERY, {
      variables: {handle, selectedOptions: getSelectedProductOptions(request)},
      cache: storefront.CacheShort(),
    }),
  ]);

  if (!product?.id) {
    throw new Response(null, {status: 404});
  }

  redirectIfHandleIsLocalized(request, {handle, data: product});

  const stoqSellingPlansRaw = parseJsonSafe(
    shop?.stoqSellingPlans?.value,
  );
  const stoqSellingPlans = extractStoqPlans(stoqSellingPlansRaw);

  if (env?.STOQ_PREORDER_DEBUG === 'true') {
    logPreorderDebug(product, stoqSellingPlans, shop?.stoqSellingPlans?.value);
  }

  const shippingPolicyBody = shop?.shippingPolicy?.body ?? null;
  const refundPolicyBody = shop?.refundPolicy?.body ?? null;

  return {product, stoqSellingPlans, shippingPolicyBody, refundPolicyBody};
}

function loadDeferredData({context}: Route.LoaderArgs) {
  const recommendedProducts = context.storefront
    .query(RECOMMENDED_PRODUCTS_QUERY, {
      cache: context.storefront.CacheShort(),
    })
    .catch((error: Error) => {
      console.error(error);
      return null;
    });

  return {recommendedProducts};
}

export default function Product() {
  const {
    product,
    recommendedProducts,
    stoqSellingPlans,
    shippingPolicyBody,
    refundPolicyBody,
  } =
    useLoaderData<typeof loader>();

  const selectedVariant = useOptimisticVariant(
    product.selectedOrFirstAvailableVariant,
    getAdjacentAndFirstAvailableVariants(product),
  );

  useSelectedOptionInUrlParam(selectedVariant.selectedOptions);

  const productOptions = getProductOptions({
    ...product,
    selectedOrFirstAvailableVariant: selectedVariant,
  });

  const {title, descriptionHtml} = product;
  const collab = getCollab(product);
  const preorderConfig = getVariantPreorderConfig(selectedVariant as any, stoqSellingPlans);

  // Everything in the gallery, in admin order; the variant image if there's nothing
  const media = getProductMedia(product);
  const gallery = media.length
    ? media
    : getProductMedia({featuredImage: selectedVariant?.image});
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const snapRef = useRef<HTMLDivElement>(null);
  const thumbsRef = useRef<HTMLDivElement>(null);

  const scrollToImage = useCallback((idx: number) => {
    setSelectedImageIndex(idx);
    snapRef.current?.scrollTo({left: idx * (snapRef.current.clientWidth || 0), behavior: 'smooth'});
  }, []);

  // Keep active thumb scrolled into view
  useEffect(() => {
    const container = thumbsRef.current;
    if (!container) return;
    const activeThumb = container.children[selectedImageIndex] as HTMLElement | undefined;
    activeThumb?.scrollIntoView({inline: 'nearest', block: 'nearest', behavior: 'smooth'});
  }, [selectedImageIndex]);

  const handleSnapScroll = useCallback(() => {
    const el = snapRef.current;
    if (!el) return;
    const idx = Math.round(el.scrollLeft / el.clientWidth);
    setSelectedImageIndex(idx);
  }, []);

  // Horizontal tabs state (denimtears style)
  const [activeTab, setActiveTab] = useState<'details' | 'shipping' | 'returns'>('details');

  // Size chart modal state
  const [sizeChartOpen, setSizeChartOpen] = useState(false);

  return (
    <>
      <div className="product">
        {/* Image Gallery - vertical scroll on desktop, swipe snap on mobile */}
        <div className="product-gallery">
          {/* Mobile: horizontal swipe/scroll-snap gallery */}
          <div
            className="product-gallery__mobile-snap"
            ref={snapRef}
            onScroll={handleSnapScroll}
          >
            {gallery.map((item, idx) => (
              <div key={item.id} className="product-gallery__mobile-snap-item">
                <ProductMedia
                  media={item}
                  alt={`${title} ${idx + 1}`}
                  sizes="100vw"
                  loading={idx === 0 ? 'eager' : 'lazy'}
                />
              </div>
            ))}
          </div>

          {/* Mobile: thumbnail strip — synced with snap gallery */}
          {gallery.length > 1 && (
            <div className="product-gallery__thumbs" ref={thumbsRef}>
              {gallery.map((item, idx) => (
                <button
                  key={item.id}
                  onClick={() => scrollToImage(idx)}
                  className={`product-gallery__thumb${
                    idx === selectedImageIndex ? ' product-gallery__thumb--active' : ''
                  }`}
                  aria-label={`View ${item.kind === 'image' ? 'image' : 'video'} ${idx + 1}`}
                >
                  <ProductMedia
                    media={item}
                    alt={`${title} ${idx + 1}`}
                    sizes="80px"
                    stillOnly
                  />
                  {item.kind !== 'image' && (
                    <span className="product-gallery__thumb-play" aria-hidden="true" />
                  )}
                </button>
              ))}
            </div>
          )}

          {/* Desktop: scrollable image column — always rendered, falls back to variant image */}
          <div className="product-gallery__scroll">
            {gallery.map((item, idx) => (
              <div
                key={item.id}
                className="product-gallery__scroll-item"
                onClick={() => setSelectedImageIndex(idx)}
              >
                <ProductMedia
                  media={item}
                  alt={`${title} ${idx + 1}`}
                  sizes="(min-width: 768px) 55vw, 100vw"
                  loading={idx < 2 ? 'eager' : 'lazy'}
                />
              </div>
            ))}
          </div>
        </div>

        {/* Product Info Sidebar */}
        <div className="product-info">
          {collab && (
            <p className="product-info__collab collab-line" style={{color: collab.color}}>
              {collab.line}
            </p>
          )}
          <h1 className="product-info__title">{title}</h1>
          <div className="product-info__price">
            {showPriceOnRequest(isEnquireProduct(product.tags), selectedVariant?.price) ? (
              <span>{PRICE_ON_REQUEST}</span>
            ) : (
              <ProductPrice
                price={selectedVariant?.price}
                compareAtPrice={selectedVariant?.compareAtPrice}
              />
            )}
            {/* {(() => {
              const inv = (product as any).totalInventory;
              return typeof inv === 'number' && inv > 0 && inv <= 5 ? (
                <p className="product-info__low-stock" aria-live="polite">
                  Only {inv} left
                </p>
              ) : null;
            })()} */}
          </div>

          <ProductForm
            productOptions={productOptions}
            selectedVariant={selectedVariant}
            onSizeChartClick={() => setSizeChartOpen(true)}
            comingSoon={product.tags?.some((t: string) => t.toUpperCase() === 'COMING_SOON') ?? false}
            preorderConfig={preorderConfig}
            enquire={
              isEnquireProduct(product.tags)
                ? {productTitle: title, productHandle: product.handle}
                : undefined
            }
            duragBundle={isDuragProduct(product)}
            shipsFrom={product.shipsFrom?.value}
          />

          {/* Horizontal Tabs (denimtears style) */}
          <div className="product-tabs-horizontal">
            <div className="product-tabs-horizontal__nav">
              <button
                className={`product-tabs-horizontal__tab ${activeTab === 'details' ? 'product-tabs-horizontal__tab--active' : ''}`}
                onClick={() => setActiveTab('details')}
              >
                Details
              </button>
              <span className="product-tabs-horizontal__sep" aria-hidden="true">·</span>
              <button
                className={`product-tabs-horizontal__tab ${activeTab === 'shipping' ? 'product-tabs-horizontal__tab--active' : ''}`}
                onClick={() => setActiveTab('shipping')}
              >
                Shipping
              </button>
              <span className="product-tabs-horizontal__sep" aria-hidden="true">·</span>
              <button
                className={`product-tabs-horizontal__tab ${activeTab === 'returns' ? 'product-tabs-horizontal__tab--active' : ''}`}
                onClick={() => setActiveTab('returns')}
              >
                Returns
              </button>
            </div>
            <div className="product-tabs-horizontal__content">
              {activeTab === 'details' && (
                <div
                  className="product-tabs-horizontal__panel"
                  dangerouslySetInnerHTML={{__html: descriptionHtml}}
                />
              )}
              {activeTab === 'shipping' && (
                shippingPolicyBody ? (
                  <div
                    className="product-tabs-horizontal__panel product-tabs-horizontal__panel--policy"
                    dangerouslySetInnerHTML={{__html: shippingPolicyBody}}
                  />
                ) : (
                  <div className="product-tabs-horizontal__panel product-tabs-horizontal__panel--policy">
                    <p>TRENDSBYAFEEZ ships worldwide.</p>
                    <p>Orders are processed and dispatched within 1–2 business days. During promotional periods or seasonal releases, processing may take up to 3–7 business days.</p>
                    <p>Once your order has been shipped, you will receive a confirmation email with tracking details.</p>
                    <h4>International Shipping</h4>
                    <p>All international orders are shipped on a DAP (Delivered At Place) basis.</p>
                    <p>Duties and taxes are not included at checkout and are the responsibility of the customer upon arrival in the destination country. These charges are set by local customs authorities and are outside of our control.</p>
                    <p>Please note, shipments to the United States may be subject to additional tariffs on selected items.</p>
                    <h4>Delivery</h4>
                    <p>Shipping costs and estimated delivery times are calculated at checkout.</p>
                  </div>
                )
              )}
              {activeTab === 'returns' && (
                refundPolicyBody ? (
                  <div
                    className="product-tabs-horizontal__panel product-tabs-horizontal__panel--policy"
                    dangerouslySetInnerHTML={{__html: refundPolicyBody}}
                  />
                ) : (
                  <div className="product-tabs-horizontal__panel product-tabs-horizontal__panel--policy">
                    <p>We operate a strict no returns, no refunds policy. All sales are final.</p>
                    <p>We do not accept returns or offer refunds for: change of mind, incorrect size selection, or preference/dissatisfaction after purchase.</p>
                    <p>We strongly recommend reviewing all product details, sizing information, and imagery before placing an order.</p>
                    <h4>Damaged or Faulty Items</h4>
                    <p>We will only offer a replacement or refund if an item arrives damaged or faulty. To be eligible:</p>
                    <ul>
                      <li>You must contact us within 48 hours of delivery</li>
                      <li>Provide clear photo/video evidence of the issue</li>
                      <li>Item(s) must be unused and in original condition</li>
                    </ul>
                    <p>If approved, we will offer a replacement (if available) or issue a refund.</p>
                    <h4>Non-Eligible Claims</h4>
                    <p>We do not accept claims for minor colour variations due to lighting or screen display, normal wear and tear, or incorrect sizing choices.</p>
                    <h4>Contact</h4>
                    <p>For all enquiries contact <a href="mailto:info@trendsbyafeez.com">info@trendsbyafeez.com</a> with your order number, description of issue, and supporting images.</p>
                    <p>By completing your purchase, you agree to this policy.</p>
                  </div>
                )
              )}
            </div>
          </div>
        </div>

        <Analytics.ProductView
          data={{
            products: [
              {
                id: product.id,
                title: product.title,
                price: selectedVariant?.price.amount || '0',
                vendor: product.vendor,
                variantId: selectedVariant?.id || '',
                variantTitle: selectedVariant?.title || '',
                quantity: 1,
              },
            ],
          }}
        />
      </div>

      {/* Size Chart Modal */}
      {sizeChartOpen && (
        <SizeChartModal
          handle={product.handle}
          onClose={() => setSizeChartOpen(false)}
        />
      )}

      {/* You May Also Like */}
      <Suspense fallback={<div className="homepage-section" style={{minHeight: '320px'}} />}>
        <Await resolve={recommendedProducts}>
          {(response) =>
            response?.products.nodes.length ? (
              <section className="homepage-section" style={{marginTop: 0}}>
                <div className="homepage-section__header">
                  <h2 className="homepage-section__title">You May Also Like</h2>
                </div>
                <div className="products-carousel">
                  {response.products.nodes
                    .filter((p: any) => p.id !== product.id)
                    .slice(0, 4)
                    .map((p: any) => (
                      <div key={p.id} className="products-carousel__item">
                        <ProductItem product={p} />
                      </div>
                    ))}
                </div>
              </section>
            ) : null
          }
        </Await>
      </Suspense>
    </>
  );
}

/* ─── Size Charts ──────────────────────────────────────────────── */
function SizeChartModal({handle, onClose}: {handle: string; onClose: () => void}) {
  const chart = getSizeChart(handle);
  // cm charts open in cm and can be switched to inches; others show as written
  const canToggle = chart.unit === 'cm';
  const [unit, setUnit] = useState<SizeUnit>(chart.unit);

  return (
    <div className="size-chart-overlay" onClick={onClose}>
      <div className="size-chart-modal" onClick={(e) => e.stopPropagation()}>
        <div className="size-chart-modal__header">
          <h3>Size Chart ({sizeChartUnitLabel(unit)})</h3>
          <div className="size-chart-modal__actions">
            {canToggle && (
              <div className="size-chart-units" role="group" aria-label="Units">
                {(['cm', 'in'] as const).map((u) => (
                  <button
                    key={u}
                    type="button"
                    className="size-chart-units__btn"
                    aria-pressed={unit === u}
                    onClick={() => setUnit(u)}
                  >
                    {u === 'cm' ? 'CM' : 'IN'}
                  </button>
                ))}
              </div>
            )}
            <button
              className="size-chart-modal__close"
              onClick={onClose}
              aria-label="Close size chart"
            >
              &times;
            </button>
          </div>
        </div>
        <div className="size-chart-modal__body">
          <div className="size-chart-table-wrap">
            <table className="size-chart-table">
              <thead>
                <tr>
                  <th></th>
                  {chart.sizes.map((s) => <th key={s}>{s}</th>)}
                </tr>
              </thead>
              <tbody>
                {chart.rows.map((row) => (
                  <tr key={row.label}>
                    <td>{row.label}</td>
                    {row.values.map((v, i) => (
                      <td key={i}>{formatSizeValue(v, chart.unit, unit)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="size-chart-modal__note">
            All measurements in {sizeChartUnitLabel(unit)}
            {unit !== chart.unit ? ' (converted from cm, to the nearest ¼ inch)' : ''}. Measurements are approximate — we recommend measuring your body and comparing with the chart above.
          </p>
        </div>
      </div>
    </div>
  );
}

/* ─── GraphQL ──────────────────────────────────────────────────── */
const PRODUCT_VARIANT_FRAGMENT = `#graphql
  fragment ProductVariant on ProductVariant {
    availableForSale
    compareAtPrice {
      amount
      currencyCode
    }
    id
    image {
      __typename
      id
      url
      altText
      width
      height
    }
    price {
      amount
      currencyCode
    }
    product {
      title
      handle
    }
    selectedOptions {
      name
      value
    }
    sku
    title
    unitPrice {
      amount
      currencyCode
    }
    stoqSellingPlanIds: metafield(namespace: "restockrocket_production", key: "selling_plan_ids") {
      value
    }
    sellingPlanAllocations(first: 20) {
      nodes {
        sellingPlan {
          id
          name
        }
      }
    }
  }
` as const;

const PRODUCT_FRAGMENT = `#graphql
  fragment Product on Product {
    collabPartner: metafield(namespace: "custom", key: "collab_partner") {
      value
    }
    collabColor: metafield(namespace: "custom", key: "collab_color") {
      value
    }
    collabTag: metafield(namespace: "custom", key: "collab_tag") {
      value
    }
    id
    title
    vendor
    handle
    descriptionHtml
    description
    tags
    shipsFrom: metafield(namespace: "custom", key: "ships_from") {
      value
    }
    encodedVariantExistence
    encodedVariantAvailability
    totalInventory
    media(first: 20) {
      nodes {
        ...ProductMedia
      }
    }
    options {
      name
      optionValues {
        name
        firstSelectableVariant {
          ...ProductVariant
        }
        swatch {
          color
          image {
            previewImage {
              url
            }
          }
        }
      }
    }
    selectedOrFirstAvailableVariant(selectedOptions: $selectedOptions, ignoreUnknownOptions: true, caseInsensitiveMatch: true) {
      ...ProductVariant
    }
    adjacentVariants (selectedOptions: $selectedOptions) {
      ...ProductVariant
    }
    seo {
      description
      title
    }
  }
  ${PRODUCT_MEDIA_FRAGMENT}
  ${PRODUCT_VARIANT_FRAGMENT}
` as const;

const PRODUCT_QUERY = `#graphql
  query Product(
    $country: CountryCode
    $handle: String!
    $language: LanguageCode
    $selectedOptions: [SelectedOptionInput!]!
  ) @inContext(country: $country, language: $language) {
    product(handle: $handle) {
      ...Product
    }
    shop {
      stoqSellingPlans: metafield(namespace: "restockrocket_production", key: "selling_plans") {
        value
      }
      shippingPolicy {
        body
      }
      refundPolicy {
        body
      }
    }
  }
  ${PRODUCT_FRAGMENT}
` as const;

const RECOMMENDED_PRODUCTS_QUERY = `#graphql
  fragment RecommendedProduct on Product {
    collabPartner: metafield(namespace: "custom", key: "collab_partner") {
      value
    }
    collabColor: metafield(namespace: "custom", key: "collab_color") {
      value
    }
    collabTag: metafield(namespace: "custom", key: "collab_tag") {
      value
    }
    id
    title
    handle
    tags
    availableForSale
    priceRange {
      minVariantPrice {
        amount
        currencyCode
      }
    }
    media(first: 2) {
      nodes {
        ...ProductMedia
      }
}
featuredImage {
      id
      url
      altText
      width
      height
    }
  }
  ${PRODUCT_MEDIA_FRAGMENT}
  query RecommendedProducts($country: CountryCode, $language: LanguageCode)
    @inContext(country: $country, language: $language) {
    products(first: 8, sortKey: UPDATED_AT, reverse: true) {
      nodes {
        ...RecommendedProduct
      }
    }
  }
` as const;
