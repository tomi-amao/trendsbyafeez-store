/**
 * Cap clip upsell — when the cart holds caps (products tagged CROWN), offer the
 * WHERE 2 NEXT CAP CLIP at a reduced price, one clip per cap.
 *
 * The reduced price itself is enforced by an automatic "Buy X Get Y" discount in
 * Shopify Admin (buy 1 CROWN-tagged product → get 1 clip at £3 off). This module only
 * decides when to show the offer; keep CAP_CLIP_OFFER_PRICE in sync with that discount.
 */

export const CAP_TAG = 'CROWN';
export const CAP_CLIP_HANDLE = 'where-2-next-cap-clip';
/** Display price for the clip when bought with a cap (GBP). */
export const CAP_CLIP_OFFER_PRICE = '5.00';

type UpsellLine = {
  quantity?: number | null;
  merchandise?: {
    product?: {handle?: string | null; tags?: string[] | null} | null;
  } | null;
};

export type CapClipOffer = {
  capCount: number;
  clipCount: number;
  /** True when the cart has more caps than discounted clips. */
  eligible: boolean;
};

function isCap(line: UpsellLine): boolean {
  const product = line.merchandise?.product;
  if (!product || product.handle === CAP_CLIP_HANDLE) return false;
  return (product.tags ?? []).some((tag) => tag.toUpperCase() === CAP_TAG);
}

export function getCapClipOffer(lines: UpsellLine[] | null | undefined): CapClipOffer {
  let capCount = 0;
  let clipCount = 0;
  for (const line of lines ?? []) {
    const qty = line.quantity ?? 0;
    if (line.merchandise?.product?.handle === CAP_CLIP_HANDLE) clipCount += qty;
    else if (isCap(line)) capCount += qty;
  }
  return {capCount, clipCount, eligible: capCount > clipCount};
}
