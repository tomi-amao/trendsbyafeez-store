/**
 * "Complete the set" — offers for customers buying a cap (products tagged CROWN):
 *
 *   cap + clip           → clip £5
 *   cap + durag          → durag £12
 *   cap + clip + durag   → clip £5, durag £10   (so the set is cap + £15)
 *
 * One clip and one durag per cap. Durags also have their own 3+ bundle price
 * (see duragBundle.ts); each durag gets whichever price is lowest.
 *
 * The prices are enforced by automatic discounts in Shopify Admin. This module only
 * drives the cart messaging, so keep these numbers in sync with those discounts.
 */
import {
  DURAG_BUNDLE_MIN_QTY,
  DURAG_BUNDLE_UNIT_PRICE,
  isDuragProduct,
} from './duragBundle';

export const CAP_TAG = 'CROWN';
export const CAP_CLIP_HANDLE = 'where-2-next-cap-clip';
/** Clip price when bought with a cap (GBP). */
export const CLIP_WITH_CAP_PRICE = 5;
/** Durag price when bought with a cap (GBP). */
export const DURAG_WITH_CAP_PRICE = 12;
/** Durag price when bought with a cap and a clip (GBP). */
export const DURAG_FULL_SET_PRICE = 10;

type SetLine = {
  quantity?: number | null;
  merchandise?: {
    product?: {handle?: string | null; tags?: string[] | null} | null;
  } | null;
};

export type SetCounts = {caps: number; clips: number; durags: number};
export type ListPrices = {clip: number; durag: number};

function isCap(product: {handle?: string | null; tags?: string[] | null}) {
  if (product.handle === CAP_CLIP_HANDLE) return false;
  return (product.tags ?? []).some((tag) => tag.toUpperCase() === CAP_TAG);
}

export function countSetItems(lines: SetLine[] | null | undefined): SetCounts {
  const counts: SetCounts = {caps: 0, clips: 0, durags: 0};
  for (const line of lines ?? []) {
    const product = line.merchandise?.product;
    if (!product) continue;
    const qty = line.quantity ?? 0;
    if (product.handle === CAP_CLIP_HANDLE) counts.clips += qty;
    else if (isDuragProduct(product)) counts.durags += qty;
    else if (isCap(product)) counts.caps += qty;
  }
  return counts;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** What the clips and durags in a cart should cost once Shopify's discounts apply. */
export function estimateSetCost(counts: SetCounts, list: ListPrices): number {
  const discountedClips = Math.min(counts.clips, counts.caps);
  const clipCost =
    discountedClips * Math.min(CLIP_WITH_CAP_PRICE, list.clip) +
    (counts.clips - discountedClips) * list.clip;

  const bundlePrice =
    counts.durags >= DURAG_BUNDLE_MIN_QTY
      ? Number(DURAG_BUNDLE_UNIT_PRICE)
      : Infinity;
  const duragPrice = (offer: number) => Math.min(list.durag, offer, bundlePrice);
  const fullSets = Math.min(counts.caps, counts.clips, counts.durags);
  const capOnly = Math.min(counts.caps, counts.durags) - fullSets;
  const rest = counts.durags - fullSets - capOnly;
  const duragCost =
    fullSets * duragPrice(DURAG_FULL_SET_PRICE) +
    capOnly * duragPrice(DURAG_WITH_CAP_PRICE) +
    rest * duragPrice(Infinity);

  return round2(clipCost + duragCost);
}

export type SetOfferItem = {
  show: boolean;
  /** How much adding one more changes the cart total (may be below its own line price). */
  addPrice: number;
};

export function getCompleteTheSetOffer(
  counts: SetCounts,
  list: ListPrices,
): {clip: SetOfferItem; durag: SetOfferItem} {
  const base = estimateSetCost(counts, list);
  const clipAdd = round2(
    estimateSetCost({...counts, clips: counts.clips + 1}, list) - base,
  );
  const duragAdd = round2(
    estimateSetCost({...counts, durags: counts.durags + 1}, list) - base,
  );
  return {
    clip: {show: counts.caps > counts.clips && clipAdd < list.clip, addPrice: clipAdd},
    durag: {
      show: counts.caps > counts.durags && duragAdd < list.durag,
      addPrice: duragAdd,
    },
  };
}
