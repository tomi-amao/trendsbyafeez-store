/** Products tagged with this (any case) can't be bought online — customers send an enquiry instead. */
export const ENQUIRE_TAG = 'ENQUIRE';

/** Shown instead of a £0 price on enquire-only products. */
export const PRICE_ON_REQUEST = 'Price on request';

/** Enquire products with no price set (0) show "Price on request" instead of £0. */
export function showPriceOnRequest(
  enquire: boolean,
  price: {amount: string} | null | undefined,
): boolean {
  return enquire && (!price || Number(price.amount) === 0);
}

export function isEnquireProduct(tags: readonly string[] | null | undefined): boolean {
  return (tags ?? []).some((tag) => tag.trim().toUpperCase() === ENQUIRE_TAG);
}
