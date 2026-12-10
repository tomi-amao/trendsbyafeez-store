import {Link, useFetcher} from 'react-router';
import {Image, Money, CartForm, type OptimisticCartLineInput} from '@shopify/hydrogen';
import {useState, useEffect, useCallback, useRef} from 'react';
import {createPortal} from 'react-dom';
import type {
  ProductItemFragment,
  CollectionItemFragment,
  RecommendedProductFragment,
} from 'storefrontapi.generated';
import {useVariantUrl} from '~/lib/variants';
import {PRICE_ON_REQUEST, isEnquireProduct, showPriceOnRequest} from '~/lib/enquire';
import {activeShipsFrom, shipsFromAttributes} from '~/lib/shipsFrom';
import {getCollab} from '~/lib/collab';
import {initialQuickViewOptions} from '~/lib/quickViewOptions';
import {ShipsFromNotice} from '~/components/ProductForm';

interface QvImage {
  id?: string | null;
  url: string;
  altText?: string | null;
  width?: number | null;
  height?: number | null;
}

const MS_PER_WEEK = 7 * 24 * 60 * 60 * 1000;

function toEstimatedShipDate(value: string): Date | null {
  const dateParts = value.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/);
  if (!dateParts) return null;

  const [, yearRaw, monthRaw, dayRaw] = dateParts;
  const year = Number.parseInt(yearRaw, 10);
  const month = Number.parseInt(monthRaw, 10);
  const day = Number.parseInt(dayRaw, 10);

  if (
    !Number.isFinite(year) ||
    !Number.isFinite(month) ||
    !Number.isFinite(day) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }

  const parsedDate = new Date(year, month - 1, day);
  return Number.isNaN(parsedDate.getTime()) ? null : parsedDate;
}

function formatEstimatedShipText(value?: string): string | undefined {
  if (!value) return undefined;

  const trimmed = value.trim();
  if (!trimmed) return undefined;

  const estimatedShipDate = toEstimatedShipDate(trimmed);
  if (estimatedShipDate) {
    const now = new Date();
    const weekUpperBound = Math.max(
      1,
      Math.ceil((estimatedShipDate.getTime() - now.getTime()) / MS_PER_WEEK),
    );
    const weekLowerBound = Math.max(0, weekUpperBound - 1);

    return `${weekLowerBound}-${weekUpperBound} weeks`;
  }

  return trimmed;
}

interface QuickViewProduct {
  id: string;
  title: string;
  handle: string;
  /** custom.ships_from metafield (YYYY-MM-DD) */
  shipsFrom?: {value?: string | null} | null;
  tags?: string[] | null;
  collabPartner?: {value?: string | null} | null;
  collabColor?: {value?: string | null} | null;
  collabTag?: {value?: string | null} | null;
  availableForSale: boolean;
  vendor?: string | null;
  featuredImage?: QvImage | null;
  images: {nodes: QvImage[]};
  priceRange: {
    minVariantPrice: {amount: string; currencyCode: string};
  };
  options: Array<{name: string; optionValues: Array<{name: string}>}>;
  variants: {
    nodes: Array<{
      id: string;
      title: string;
      availableForSale: boolean;
      selectedOptions: Array<{name: string; value: string}>;
      price: {amount: string; currencyCode: string};
    }>;
  };
}

type QuickViewPreorderConfig = {
  isPreorder: boolean;
  sellingPlanId?: string;
  buttonText?: string;
  estimatedShipText?: string;
  depositPercentage?: number | null;
};

type ProductCardProduct =
  | CollectionItemFragment
  | ProductItemFragment
  | RecommendedProductFragment;

// Extended type to access optional fields added to queries (run codegen after)
type ProductWithExtras = ProductCardProduct & {
  totalInventory?: number | null;
  images?: {nodes: QvImage[]} | null;
  tags?: string[];
  options?: Array<{name: string; optionValues: Array<{name: string}>}> | null;
  collabPartner?: {value?: string | null} | null;
  collabColor?: {value?: string | null} | null;
  collabTag?: {value?: string | null} | null;
};

/** "£120 GBP" / "£8.50 GBP" — drops .00 on whole amounts, always shows the currency code. */
export function formatCardPrice(money: {amount: string; currencyCode: string}): string {
  const amount = Number(money.amount);
  const whole = Number.isInteger(amount);
  const formatted = new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: money.currencyCode,
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  }).format(amount);
  return `${formatted} ${money.currencyCode}`;
}

/**
 * Muted second line under the product name, e.g. "1 Color" / "3 Colors".
 * Counts the values of a Color/Colour option; products without one count as 1.
 * Returns null when the query didn't include `options`.
 */
function getColorLabel(product: ProductCardProduct): string | null {
  const options = (product as ProductWithExtras).options;
  if (!options) return null;
  const colorOption = options.find((o) => /^colou?rs?$/i.test(o.name.trim()));
  const count = Math.max(1, colorOption?.optionValues.length ?? 1);
  return `${count} ${count === 1 ? 'Color' : 'Colors'}`;
}

const LOW_STOCK_THRESHOLD = 5;

function getAvailability(product: ProductCardProduct): boolean {
  if ('availableForSale' in product) return product.availableForSale as boolean;
  return true;
}

function getTotalInventory(product: ProductCardProduct): number | null {
  const p = product as ProductWithExtras;

  return typeof p.totalInventory === 'number' ? p.totalInventory : null;
}

function getSecondImage(product: ProductCardProduct): QvImage | null {
  const p = product as ProductWithExtras;
  const nodes = p.images?.nodes;
  return nodes && nodes.length > 1 ? nodes[1] : null;
}

function isComingSoon(product: ProductCardProduct): boolean {
  const p = product as ProductWithExtras;
  return p.tags?.some((t) => t.toUpperCase() === 'COMING_SOON') ?? false;
}

function isPreorder(product: ProductCardProduct): boolean {
  const p = product as ProductWithExtras;
  return (
    p.tags?.some((tag) => {
      const normalized = tag.trim().toUpperCase().replace(/[\s_-]+/g, '');
      return normalized.includes('PREORDER');
    }) ?? false
  );
}

export function ProductItem({
  product,
  loading,
  showCollectionPreorderBadge = false,
}: {
  product: ProductCardProduct;
  loading?: 'eager' | 'lazy';
  showCollectionPreorderBadge?: boolean;
}) {
  const [quickViewOpen, setQuickViewOpen] = useState(false);
  const variantUrl = useVariantUrl(product.handle);
  const image = product.featuredImage;
  // Enquire-only products are never shown as sold out — they aren't bought online
  const available =
    getAvailability(product) || isEnquireProduct((product as ProductWithExtras).tags);
  const enquire = isEnquireProduct((product as ProductWithExtras).tags);
  const comingSoon = isComingSoon(product);
  const preorder = isPreorder(product);
  const collab = getCollab(product as ProductWithExtras);
  const showPreorderBadge = showCollectionPreorderBadge && available && !comingSoon && preorder;
  const inventory = getTotalInventory(product);
  const isLowStock = inventory !== null && inventory > 0 && inventory <= LOW_STOCK_THRESHOLD;
  const secondImage = getSecondImage(product);
  const colorLabel = getColorLabel(product);

  const openQuickView = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setQuickViewOpen(true);
  }, []);

  const closeQuickView = useCallback(() => setQuickViewOpen(false), []);

  useEffect(() => {
    if (!quickViewOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeQuickView();
    };
    document.addEventListener('keydown', handler);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handler);
      document.body.style.overflow = '';
    };
  }, [quickViewOpen, closeQuickView]);

  return (
    <>
      <div
        className={`product-card-wrapper${!available ? (comingSoon ? ' product-card-wrapper--coming-soon' : ' product-card-wrapper--sold-out') : ''}${collab ? ' product-card-wrapper--collab' : ''}`}
        style={collab ? ({'--collab-color': collab.color} as React.CSSProperties) : undefined}
      >
        {/* Image area with overlaid controls */}
        <div className="product-card__fig">
          <Link className="product-card" prefetch="intent" to={variantUrl} tabIndex={-1} aria-hidden="true">
            <div className={`product-card__image${secondImage ? ' product-card__image--has-hover' : ''}`}>
              {!image && (
                <span className="product-card__no-image" aria-hidden="true">
                  Image coming soon
                </span>
              )}
              {image && (
                <Image
                  className="product-card__image-primary"
                  alt={image.altText || product.title}
                  aspectRatio="3/4"
                  data={image}
                  loading={loading}
                  sizes="(min-width: 768px) 25vw, 50vw"
                />
              )}
              {secondImage && (
                <Image
                  className="product-card__image-hover"
                  alt={secondImage.altText || product.title}
                  aspectRatio="3/4"
                  data={secondImage}
                  loading="lazy"
                  sizes="(min-width: 768px) 25vw, 50vw"
                />
              )}
              {collab && (
                <span className="product-card__collab-tag">{collab.tag}</span>
              )}
              {(!available || showPreorderBadge) && (
                <div
                  className={`product-card__sold-out-badge${comingSoon ? ' product-card__sold-out-badge--coming-soon' : ''}${showPreorderBadge ? ' product-card__sold-out-badge--preorder' : ''}`}
                  aria-label={
                    !available
                      ? comingSoon
                        ? 'Coming soon'
                        : 'Sold out'
                      : 'Pre-order'
                  }
                >
                  <span>{!available ? (comingSoon ? 'Coming Soon' : 'Sold Out') : 'Pre-order'}</span>
                </div>
              )}
              {/* {available && isLowStock && (
                <div className="product-card__low-stock-badge" aria-label={`Only ${inventory} left`}>
                  <span>Only {inventory} left</span>
                </div>
              )} */}
            </div>
          </Link>
          {/* Quick View — desktop hover */}
          <button
            className="product-card__quickview"
            onClick={openQuickView}
            aria-label={`Quick view ${product.title}`}
          >
            Quick View
          </button>
          {/* Add button — mobile only */}
          <button
            className="product-card__mobile-add"
            onClick={openQuickView}
            aria-label={`Quick view ${product.title}`}
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
              <path d="M7 1v12M1 7h12" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        {/* Product info — separate focusable link */}
        <Link className="product-card__info" prefetch="intent" to={variantUrl}>
          <span className="product-card__row">
            <h4 className="product-card__title">{product.title}</h4>
            <span className="product-card__price">
              {showPriceOnRequest(enquire, product.priceRange.minVariantPrice)
                ? PRICE_ON_REQUEST
                : formatCardPrice(product.priceRange.minVariantPrice)}
            </span>
          </span>
          {collab && (
            <span className="product-card__collab-line">{collab.line}</span>
          )}
          {colorLabel && (
            <span className="product-card__meta">{colorLabel}</span>
          )}
          {/* {available && isLowStock && (
            <span className="product-card__low-stock-text" aria-live="polite">
              Only {inventory} left
            </span>
          )} */}
        </Link>
      </div>

      {quickViewOpen && typeof document !== 'undefined' &&
        createPortal(
          <QuickViewPanel
            handle={product.handle}
            variantUrl={variantUrl}
            onClose={closeQuickView}
            comingSoon={comingSoon}
            preorder={showCollectionPreorderBadge && preorder && !comingSoon}
            enquire={enquire}
          />,
          document.body,
        )}
    </>
  );
}

/* ─── Quick View Panel (sidebar desktop / bottom sheet mobile) ─── */
function QuickViewPanel({
  handle,
  variantUrl,
  onClose,
  comingSoon,
  preorder,
  enquire,
}: {
  handle: string;
  variantUrl: string;
  onClose: () => void;
  comingSoon: boolean;
  preorder: boolean;
  /** Enquire-only product: link to the product page's enquiry form instead of adding to cart. */
  enquire: boolean;
}) {
  const fetcher = useFetcher<{
    product: QuickViewProduct;
    preorderByVariantId?: Record<string, QuickViewPreorderConfig>;
  }>();
  const cartFetcher = useFetcher({key: `qv-cart-${handle}`});
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({});
  const [activeImgIdx, setActiveImgIdx] = useState(0);
  const [addedToCart, setAddedToCart] = useState(false);
  const touchStartX = useRef<number | null>(null);
  const cartWasSubmitting = useRef(false);

  useEffect(() => {
    if (cartFetcher.state !== 'idle') {
      cartWasSubmitting.current = true;
    } else if (cartWasSubmitting.current) {
      cartWasSubmitting.current = false;
      setAddedToCart(true);
      const t = setTimeout(() => setAddedToCart(false), 2000);
      return () => clearTimeout(t);
    }
  }, [cartFetcher.state]);

  useEffect(() => {
    fetcher.load(`/api/quick-view/${handle}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handle]);

  const product = fetcher.data?.product;
  const loading = fetcher.state === 'loading';

  useEffect(() => {
    if (!product) return;
    // Start on the first in-stock variant, so a sold-out first size doesn't show "Sold out"
    setSelectedOptions(initialQuickViewOptions(product));
  }, [product]);

  const selectedVariant =
    product?.variants.nodes.find((v) =>
      v.selectedOptions.every((opt) => selectedOptions[opt.name] === opt.value),
    ) ?? product?.variants.nodes[0];

  const selectedPreorderConfig =
    selectedVariant && fetcher.data?.preorderByVariantId
      ? fetcher.data.preorderByVariantId[selectedVariant.id]
      : undefined;
  const isPreorder = selectedPreorderConfig?.isPreorder ?? preorder;
  const preorderButtonText = selectedPreorderConfig?.buttonText;
  const preorderEstimatedShipText = formatEstimatedShipText(
    selectedPreorderConfig?.estimatedShipText,
  );
  const shipsFromDate = activeShipsFrom(product?.shipsFrom?.value);
  const qvCollab = getCollab(product);
  const qvLineAttributes = [
    ...(isPreorder && preorderEstimatedShipText
      ? [{key: 'Estimated ship date', value: preorderEstimatedShipText}]
      : []),
    ...shipsFromAttributes(product?.shipsFrom?.value),
  ];
  const preorderLineAttributes = qvLineAttributes.length ? qvLineAttributes : undefined;

  const isVariantAvailable = selectedVariant?.availableForSale ?? false;

  // Build gallery: prefer images array, fall back to featuredImage
  const qvImages: QvImage[] =
    product?.images?.nodes?.length
      ? product.images.nodes
      : product?.featuredImage
        ? [product.featuredImage]
        : [];
  const clampedIdx = Math.min(activeImgIdx, Math.max(0, qvImages.length - 1));
  const qvActiveImg = qvImages[clampedIdx];

  return (
    <>
      <div className="quickview-backdrop" onClick={onClose} aria-hidden="true" />
      <div
        className="quickview-panel"
        role="dialog"
        aria-modal="true"
        aria-label={product ? `Quick view: ${product.title}` : 'Quick view'}
      >
        <button className="quickview-panel__close" onClick={onClose} aria-label="Close quick view">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
            <path d="M2 2L14 14M14 2L2 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>

        {loading ? (
          <div className="quickview-panel__loading">
            <div className="quickview-panel__spinner" />
          </div>
        ) : product ? (
          <div className="quickview-panel__inner">
            {qvImages.length > 0 && (
              <div
                className="quickview-panel__image"
                onTouchStart={(e) => { touchStartX.current = e.touches[0].clientX; }}
                onTouchEnd={(e) => {
                  if (touchStartX.current === null) return;
                  const dx = e.changedTouches[0].clientX - touchStartX.current;
                  touchStartX.current = null;
                  if (Math.abs(dx) < 30) return;
                  if (dx < 0) setActiveImgIdx((n) => (n + 1) % qvImages.length);
                  else setActiveImgIdx((n) => (n - 1 + qvImages.length) % qvImages.length);
                }}
              >
                {qvActiveImg && (
                  <Image
                    alt={qvActiveImg.altText || product.title}
                    data={qvActiveImg}
                    sizes="(min-width: 768px) 400px, 100vw"
                    loading="eager"
                  />
                )}
                {qvImages.length > 1 && (
                  <>
                    <button
                      className="quickview-panel__img-prev"
                      onClick={() =>
                        setActiveImgIdx(
                          (n) => (n - 1 + qvImages.length) % qvImages.length,
                        )
                      }
                      aria-label="Previous image"
                    >
                      <svg width="8" height="14" viewBox="0 0 8 14" fill="none" aria-hidden="true">
                        <path d="M7 1L1 7L7 13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </button>
                    <button
                      className="quickview-panel__img-next"
                      onClick={() =>
                        setActiveImgIdx((n) => (n + 1) % qvImages.length)
                      }
                      aria-label="Next image"
                    >
                      <svg width="8" height="14" viewBox="0 0 8 14" fill="none" aria-hidden="true">
                        <path d="M1 1L7 7L1 13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </button>
                    <div className="quickview-panel__img-dots" aria-hidden="true">
                      {qvImages.map((_, i) => (
                        <button
                          key={i}
                          className={`quickview-panel__img-dot${i === clampedIdx ? ' quickview-panel__img-dot--active' : ''}`}
                          onClick={() => setActiveImgIdx(i)}
                          aria-label={`View image ${i + 1}`}
                        />
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
            <div className="quickview-panel__info">
              {qvCollab ? (
                <p className="quickview-panel__vendor collab-line" style={{color: qvCollab.color}}>
                  {qvCollab.line}
                </p>
              ) : product.vendor && (
                <p className="quickview-panel__vendor">{product.vendor}</p>
              )}
              <h2 className="quickview-panel__title">{product.title}</h2>
              {!enquire && (isPreorder || comingSoon || !isVariantAvailable) && (
                <div
                  className={`quickview-panel__status-badge${isPreorder ? ' quickview-panel__status-badge--preorder' : ''}${comingSoon ? ' quickview-panel__status-badge--coming-soon' : ''}`}
                  aria-live="polite"
                >
                  <span>
                    {isPreorder
                      ? 'Pre-order'
                      : comingSoon
                        ? 'Coming Soon'
                        : 'Sold Out'}
                  </span>
                </div>
              )}
              <p className="quickview-panel__price">
                {showPriceOnRequest(enquire, selectedVariant?.price ?? product.priceRange.minVariantPrice) ? (
                  PRICE_ON_REQUEST
                ) : (
                  <Money data={(selectedVariant?.price ?? product.priceRange.minVariantPrice) as any} />
                )}
              </p>
              {shipsFromDate && <ShipsFromNotice date={shipsFromDate} />}
              {isPreorder && preorderEstimatedShipText && (
                <p className="quickview-panel__preorder-note">
                  Estimated ship date: {preorderEstimatedShipText}
                </p>
              )}

              {product.options.map((opt) => {
                if (opt.optionValues.length <= 1) return null;
                const optionVariants = opt.optionValues.map((v) => {
                  const match = product.variants.nodes.find((variant) =>
                    variant.selectedOptions.some(
                      (sel) => sel.name === opt.name && sel.value === v.name,
                    ),
                  );
                  return {name: v.name, available: match?.availableForSale ?? false};
                });
                return (
                  <div className="quickview-panel__option" key={opt.name}>
                    <p className="quickview-panel__option-label">
                      {opt.name}
                      {selectedOptions[opt.name] && (
                        <span className="quickview-panel__option-selected">
                          {' '}&mdash; {selectedOptions[opt.name]}
                        </span>
                      )}
                    </p>
                    <div className="quickview-panel__option-values">
                      {optionVariants.map(({name, available}) => (
                        <button
                          key={name}
                          type="button"
                          className={`quickview-panel__opt-btn${
                            selectedOptions[opt.name] === name
                              ? ' quickview-panel__opt-btn--selected'
                              : ''
                          }${!available ? ' quickview-panel__opt-btn--unavailable' : ''}`}
                          onClick={() =>
                            setSelectedOptions((prev) => ({...prev, [opt.name]: name}))
                          }
                          disabled={!available}
                          aria-pressed={selectedOptions[opt.name] === name}
                        >
                          {name}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}

              {enquire && (
                <Link
                  to={`${variantUrl}${variantUrl.includes('?') ? '&' : '?'}enquire`}
                  className="quickview-panel__add-to-cart quickview-panel__enquire"
                  prefetch="intent"
                  onClick={onClose}
                >
                  Enquire
                </Link>
              )}

              {!enquire && selectedVariant && (
                <CartForm
                  fetcherKey={`qv-cart-${handle}`}
                  route="/cart"
                  inputs={{
                    lines: [
                      {
                        merchandiseId: selectedVariant.id,
                        quantity: 1,
                        ...(preorderLineAttributes
                          ? {attributes: preorderLineAttributes}
                          : {}),
                        ...(isPreorder && selectedPreorderConfig?.sellingPlanId
                          ? {sellingPlanId: selectedPreorderConfig.sellingPlanId}
                          : {}),
                      } satisfies OptimisticCartLineInput,
                    ],
                  }}
                  action={CartForm.ACTIONS.LinesAdd}
                >
                  {() => (
                    <button
                      type="submit"
                      className={`quickview-panel__add-to-cart${isPreorder ? ' quickview-panel__add-to-cart--preorder' : ''}${addedToCart ? ' quickview-panel__add-to-cart--added' : ''}`}
                      disabled={!isVariantAvailable || cartFetcher.state !== 'idle'}
                    >
                      {addedToCart
                        ? 'Added to Cart'
                        : isVariantAvailable
                          ? isPreorder
                            ? preorderButtonText || 'Pre-order'
                            : 'Add to Cart'
                          : comingSoon
                            ? 'Coming Soon'
                            : 'Sold Out'}
                    </button>
                  )}
                </CartForm>
              )}

              <Link
                to={variantUrl}
                className="quickview-panel__view-details"
                prefetch="intent"
                onClick={onClose}
              >
                View Full Details
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
                  <path d="M2 5H8M5 2L8 5L5 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </Link>
            </div>
          </div>
        ) : (
          <div className="quickview-panel__error">
            <p>Unable to load product details.</p>
            <Link to={variantUrl} className="quickview-panel__view-details" onClick={onClose}>
              View product page →
            </Link>
          </div>
        )}
      </div>
    </>
  );
}
