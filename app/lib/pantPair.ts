/**
 * Pant pair — £5 off any cap (tagged CROWN) bought with a TRANSIT CARGO PANT CCH.
 *
 * Enforced in Shopify Admin by the automatic "Cap + cargo pant pair" discount (buy X
 * get Y): buy 1 pant (any size) → £5 off 1 cap from the "Crowns" collection, no limit
 * per order, so each pant discounts one cap. Neither caps alone nor pants alone
 * qualify, and no minimum spend needs updating when prices change.
 * Keep PAIR_SAVING in sync with the discount value.
 */
import {isCap} from './completeTheSet';

export const PAIR_PANT_HANDLE = 'transit-cargo-pant-cch';
/** Saving on the pair (GBP), taken off the cap. */
export const PAIR_SAVING = 5;

type PairLine = {
  quantity?: number | null;
  merchandise?: {
    product?: {handle?: string | null; tags?: string[] | null} | null;
  } | null;
};

export type PantPairOffer = {
  caps: number;
  pants: number;
  /** Which half of the pair to nudge, or null when every item is already paired. */
  suggest: 'cap' | 'pant' | null;
};

export function getPantPairOffer(
  lines: PairLine[] | null | undefined,
): PantPairOffer {
  let caps = 0;
  let pants = 0;
  for (const line of lines ?? []) {
    const product = line.merchandise?.product;
    if (!product) continue;
    const qty = line.quantity ?? 0;
    if (product.handle === PAIR_PANT_HANDLE) pants += qty;
    else if (isCap(product)) caps += qty;
  }
  const suggest = caps > pants ? 'pant' : pants > caps ? 'cap' : null;
  return {caps, pants, suggest};
}
