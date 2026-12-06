/**
 * Durag bundle — buy 3 or more products tagged DURAG and each one is £11.
 *
 * The price itself is enforced by an automatic "Amount off products" discount in
 * Shopify Admin (DURAG collection, minimum quantity 3, £4 off each item). This module
 * only drives the on-site messaging; keep DURAG_BUNDLE_UNIT_PRICE in sync with it.
 */

export const DURAG_TAG = 'DURAG';
export const DURAG_BUNDLE_MIN_QTY = 3;
/** Per-durag price once the bundle is unlocked (GBP). */
export const DURAG_BUNDLE_UNIT_PRICE = '11.00';

export function isDuragProduct(
  product: {tags?: string[] | null} | null | undefined,
): boolean {
  return (product?.tags ?? []).some((tag) => tag.toUpperCase() === DURAG_TAG);
}

/** Bundle price for `quantity` durags, as a money amount string. */
export function duragBundleTotal(quantity = DURAG_BUNDLE_MIN_QTY): string {
  return (Number(DURAG_BUNDLE_UNIT_PRICE) * quantity).toFixed(2);
}

type BundleLine = {
  quantity?: number | null;
  cost?: {
    totalAmount?: {amount?: string | null} | null;
    amountPerQuantity?: {amount?: string | null} | null;
  } | null;
  merchandise?: {
    id?: string | null;
    product?: {handle?: string | null; tags?: string[] | null} | null;
  } | null;
};

export type DuragBundleProgress = {
  /** Total durags in the cart. */
  count: number;
  /** Durags still needed to unlock the bundle price (0 once unlocked). */
  remaining: number;
  unlocked: boolean;
  /** True when Shopify has actually discounted the durag lines. */
  discountApplied: boolean;
  /** Variant to add when nudging, taken from the first durag line. */
  variantId: string | null;
};

export function getDuragBundleProgress(
  lines: BundleLine[] | null | undefined,
): DuragBundleProgress {
  let count = 0;
  let paid = 0;
  let full = 0;
  let variantId: string | null = null;

  for (const line of lines ?? []) {
    if (!isDuragProduct(line.merchandise?.product)) continue;
    const qty = line.quantity ?? 0;
    count += qty;
    variantId ??= line.merchandise?.id ?? null;
    paid += Number(line.cost?.totalAmount?.amount ?? 0);
    full += Number(line.cost?.amountPerQuantity?.amount ?? 0) * qty;
  }

  const remaining = Math.max(0, DURAG_BUNDLE_MIN_QTY - count);
  return {
    count,
    remaining,
    unlocked: count >= DURAG_BUNDLE_MIN_QTY,
    discountApplied: count > 0 && paid < full - 0.005,
    variantId,
  };
}
