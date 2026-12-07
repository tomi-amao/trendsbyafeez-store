/**
 * "Complete the set" — offers for customers buying a cap (products tagged CROWN).
 * Shopify's automatic discounts (verified against live carts):
 *
 *   cap + clip           → clip £5            (cap clip: buy a cap, £3 off a clip)
 *   cap + durag          → durag £12          (buy a cap, £3 off a durag)
 *   clip + durag         → durag £7, clip £8  (full set: buy a clip, £8 off a durag)
 *   3+ durags            → £10 each           (durag bundle, see duragBundle.ts)
 *
 * So cap + clip + durag totals cap + £15. In Shopify each item can take part in only
 * one "buy X get Y" deal, so a cap unlocks either a clip or a durag, and a clip used
 * for the full set isn't discounted itself. Each durag gets whichever price is lowest.
 *
 * This module only drives the cart messaging; keep the numbers in sync with Shopify.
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
/** Discount on a durag bought with a clip — the "full set" (GBP). */
export const FULL_SET_DURAG_DISCOUNT = 8;

type SetLine = {
  quantity?: number | null;
  merchandise?: {
    product?: {handle?: string | null; tags?: string[] | null} | null;
  } | null;
};

export type SetCounts = {caps: number; clips: number; durags: number};
export type ListPrices = {clip: number; durag: number};

/** A cap for the cap deals: any product tagged CROWN (the clip is excluded). */
export function isCap(product: {handle?: string | null; tags?: string[] | null}) {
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

/**
 * How many caps the clips and durags need to get their cap prices: clips paired with
 * a durag use the full-set deal instead, and 3+ durags use the bundle.
 */
export function capsNeededForSet(counts: SetCounts): number {
  const fullSets = Math.min(counts.clips, counts.durags);
  const loneClips = counts.clips - fullSets;
  const loneDurags =
    counts.durags >= DURAG_BUNDLE_MIN_QTY ? 0 : counts.durags - fullSets;
  return loneClips + loneDurags;
}

/** What the clips and durags in a cart should cost once Shopify's discounts apply. */
export function estimateSetCost(counts: SetCounts, list: ListPrices): number {
  const bundlePrice =
    counts.durags >= DURAG_BUNDLE_MIN_QTY
      ? Number(DURAG_BUNDLE_UNIT_PRICE)
      : Infinity;
  const duragPrice = (offer: number) => Math.min(list.durag, offer, bundlePrice);

  // Full sets: the clip unlocks the durag discount and stays full price
  const fullSets = Math.min(counts.clips, counts.durags);
  let cost =
    fullSets * (list.clip + duragPrice(list.durag - FULL_SET_DURAG_DISCOUNT));

  // Each cap then unlocks one remaining clip or durag
  let capsLeft = counts.caps;
  const loneClips = counts.clips - fullSets;
  const capClips = Math.min(loneClips, capsLeft);
  capsLeft -= capClips;
  cost +=
    capClips * Math.min(CLIP_WITH_CAP_PRICE, list.clip) +
    (loneClips - capClips) * list.clip;

  const loneDurags = counts.durags - fullSets;
  const capDurags = Math.min(loneDurags, capsLeft);
  cost +=
    capDurags * duragPrice(DURAG_WITH_CAP_PRICE) +
    (loneDurags - capDurags) * duragPrice(Infinity);

  return round2(cost);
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
