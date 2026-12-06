/**
 * CCH pair — £5 off when INCOGNITO CROWN 'CAMO CCH' and TRANSIT CARGO PANT CCH are
 * in the same cart.
 *
 * Enforced in Shopify Admin by an automatic "Amount off products" discount: £5 once
 * per order on those two products, with a minimum spend equal to cap + pant
 * (currently £50 + £100 = £150). If either price changes, update that minimum too.
 * Keep CCH_PAIR_SAVING in sync with the discount value.
 */

export const CCH_CAP_HANDLE = 'incognito-crown-camo-cch';
export const CCH_PANT_HANDLE = 'transit-cargo-pant-cch';
/** Saving on the pair (GBP), taken off the pant. */
export const CCH_PAIR_SAVING = 5;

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
