/**
 * Per-line discount display for the cart, mirroring Shopify checkout: the price before
 * discounts struck through, the price after, and a tag per discount with its amount
 * (e.g. "Cap + cargo pant pair (−£5.00)").
 */

type Money = {amount?: string | null; currencyCode?: string | null};

type DiscountLine = {
  cost?: {
    totalAmount?: Money | null;
    subtotalAmount?: Money | null;
  } | null;
  discountAllocations?: Array<{
    discountedAmount?: Money | null;
    title?: string | null;
    code?: string | null;
  }> | null;
};

export type LineDiscount = {label: string; amount: number};

export type LineDiscountSummary = {
  /** Pre-discount line total, only when the line is actually discounted. */
  original: number | null;
  /** One entry per discount, largest first, merged by name. */
  discounts: LineDiscount[];
};

const round2 = (n: number) => Math.round(n * 100) / 100;

export function getLineDiscounts(line: DiscountLine | null | undefined): LineDiscountSummary {
  const byLabel = new Map<string, number>();
  for (const allocation of line?.discountAllocations ?? []) {
    const amount = Number(allocation?.discountedAmount?.amount ?? 0);
    if (!(amount > 0)) continue;
    const label = (allocation.title || allocation.code || 'Discount').trim();
    byLabel.set(label, (byLabel.get(label) ?? 0) + amount);
  }
  const discounts = [...byLabel.entries()]
    .map(([label, amount]) => ({label, amount: round2(amount)}))
    .sort((a, b) => b.amount - a.amount);

  const total = Number(line?.cost?.totalAmount?.amount ?? NaN);
  const subtotal = Number(line?.cost?.subtotalAmount?.amount ?? NaN);
  const original =
    Number.isFinite(total) && Number.isFinite(subtotal) && subtotal - total > 0.005
      ? round2(subtotal)
      : null;

  return {original, discounts};
}
