/**
 * Decides which cart offers to show so we never advertise a combination Shopify
 * won't honour.
 *
 * Shopify lets each item take part in only one "buy X get Y" deal: a cap that gets
 * the pant-pair saving can't also unlock the clip/durag prices, and vice versa
 * (verified against live carts). So:
 *  - each cap paired with a pant is "used" and doesn't count towards the set offers
 *  - the pant is only suggested for a cap that isn't needed for a clip/durag deal
 *    (a clip + durag pair doesn't need a cap: the clip unlocks the full-set price)
 */
import {capsNeededForSet, countSetItems, type SetCounts} from './completeTheSet';
import {getPantPairOffer, type PantPairOffer} from './pantPair';

type PlanLine = {
  quantity?: number | null;
  merchandise?: {
    product?: {handle?: string | null; tags?: string[] | null} | null;
  } | null;
};

export type CartOfferPlan = {
  /** Counts for the "complete the set" offers, excluding caps used by the pant pair. */
  setCounts: SetCounts;
  /** Which half of the pant pair to suggest, if any. */
  pairSuggest: PantPairOffer['suggest'];
};

export function planCartOffers(
  lines: PlanLine[] | null | undefined,
): CartOfferPlan {
  const counts = countSetItems(lines);
  const pair = getPantPairOffer(lines);

  const pairs = Math.min(pair.caps, pair.pants);
  const setCounts = {...counts, caps: Math.max(0, counts.caps - pairs)};

  let pairSuggest = pair.suggest;
  if (pairSuggest === 'pant') {
    // Only suggest the pant for a cap that isn't already paired or needed for a clip/durag
    const freeCaps = pair.caps - pair.pants - capsNeededForSet(counts);
    if (freeCaps <= 0) pairSuggest = null;
  }

  return {setCounts, pairSuggest};
}
