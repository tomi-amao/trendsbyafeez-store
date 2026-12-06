/**
 * Decides which cart offers to show so we never advertise a combination Shopify
 * won't honour.
 *
 * Shopify lets each item take part in only one cap deal: a CCH cap that gets the
 * CCH pair saving can't also unlock the clip/durag prices, and vice versa (verified
 * against live carts). So:
 *  - each CCH cap paired with a pant is "used" and doesn't count towards the set offers
 *  - the pant is only suggested for a CCH cap that isn't needed for a clip/durag deal
 *    (a clip + durag pair doesn't need a cap: the clip unlocks the full-set price)
 */
import {capsNeededForSet, countSetItems, type SetCounts} from './completeTheSet';
import {getCchPairOffer, type CchPairOffer} from './cchPair';

type PlanLine = {
  quantity?: number | null;
  merchandise?: {
    product?: {handle?: string | null; tags?: string[] | null} | null;
  } | null;
};

export type CartOfferPlan = {
  /** Counts for the "complete the set" offers, excluding caps used by the CCH pair. */
  setCounts: SetCounts;
  /** Which half of the CCH pair to suggest, if any. */
  cchSuggest: CchPairOffer['suggest'];
};

export function planCartOffers(
  lines: PlanLine[] | null | undefined,
): CartOfferPlan {
  const counts = countSetItems(lines);
  const cch = getCchPairOffer(lines);

  const pairs = Math.min(cch.caps, cch.pants);
  const setCounts = {...counts, caps: Math.max(0, counts.caps - pairs)};

  let cchSuggest = cch.suggest;
  if (cchSuggest === 'pant') {
    // Other caps take the clip/durag deals first; a CCH cap is only needed if they run out
    const otherCaps = counts.caps - cch.caps;
    const cchCapsNeededForSet = Math.max(0, capsNeededForSet(counts) - otherCaps);
    const freeCchCaps = cch.caps - cch.pants - cchCapsNeededForSet;
    if (freeCchCaps <= 0) cchSuggest = null;
  }

  return {setCounts, cchSuggest};
}
