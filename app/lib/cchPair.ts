/**
 * CCH pair — £10 off when INCOGNITO CROWN 'CAMO CCH' and TRANSIT CARGO PANT CCH are
 * in the same cart (one saving per cap + pant pair).
 *
 * The saving is enforced by an automatic "Buy X Get Y" discount in Shopify Admin
 * (buy the cap, get £10 off the pant). Keep CCH_PAIR_SAVING in sync with it.
 */

export const CCH_CAP_HANDLE = 'incognito-crown-camo-cch';
export const CCH_PANT_HANDLE = 'transit-cargo-pant-cch';
/** Saving on the pair (GBP), taken off the pant. */
export const CCH_PAIR_SAVING = 10;

type PairLine = {
  quantity?: number | null;
  merchandise?: {product?: {handle?: string | null} | null} | null;
};

export type CchPairOffer = {
  caps: number;
  pants: number;
  /** Which half of the pair to nudge, or null when every item is already paired. */
  suggest: 'cap' | 'pant' | null;
};

export function getCchPairOffer(lines: PairLine[] | null | undefined): CchPairOffer {
  let caps = 0;
  let pants = 0;
  for (const line of lines ?? []) {
    const handle = line.merchandise?.product?.handle;
    if (handle === CCH_CAP_HANDLE) caps += line.quantity ?? 0;
    else if (handle === CCH_PANT_HANDLE) pants += line.quantity ?? 0;
  }
  const suggest = caps > pants ? 'pant' : pants > caps ? 'cap' : null;
  return {caps, pants, suggest};
}
