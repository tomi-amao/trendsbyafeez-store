/**
 * "Ships from" dates — a product metafield (custom.ships_from, type date) that holds
 * an item back until a dispatch date. When the cart contains such an item the whole
 * order is dispatched together from that date.
 *
 * The date is shown on the product page and quick view, attached to the cart line as a
 * "Ships from" attribute (which Shopify shows in checkout, the confirmation email and
 * the Admin order), and summarised in a cart banner. Everything hides itself once the
 * date has arrived, so the metafield can be left in place or cleared at leisure.
 */

export const SHIPS_FROM_ATTRIBUTE = 'Ships from';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Today's date in the UK as YYYY-MM-DD (dates are compared as strings). */
export function todayInUk(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/London',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** The ships-from date if it is valid and still in the future, otherwise null. */
export function activeShipsFrom(
  value: string | null | undefined,
  now: Date = new Date(),
): string | null {
  if (!value || !ISO_DATE.test(value)) return null;
  return value > todayInUk(now) ? value : null;
}

/** "2026-12-11" → "11 December" (adds the year if it isn't this year). */
export function formatShipsFrom(date: string, now: Date = new Date()): string {
  const [year, month, day] = date.split('-').map(Number);
  const label = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, day)));
  return String(year) === todayInUk(now).slice(0, 4) ? label : `${label} ${year}`;
}

/** Cart line attributes to attach when adding a product with an active ships-from date. */
export function shipsFromAttributes(
  value: string | null | undefined,
  now: Date = new Date(),
): Array<{key: string; value: string}> {
  const date = activeShipsFrom(value, now);
  return date ? [{key: SHIPS_FROM_ATTRIBUTE, value: formatShipsFrom(date, now)}] : [];
}

type ShipsFromLine = {
  merchandise?: {
    product?: {
      title?: string | null;
      shipsFrom?: {value?: string | null} | null;
    } | null;
  } | null;
};

export type CartShipsFrom = {
  /** Latest active date in the cart — the whole order waits for it. */
  date: string;
  label: string;
  /** Products holding the order back to that date. */
  titles: string[];
};

export function getCartShipsFrom(
  lines: ShipsFromLine[] | null | undefined,
  now: Date = new Date(),
): CartShipsFrom | null {
  let date: string | null = null;
  let titles: string[] = [];
  for (const line of lines ?? []) {
    const product = line.merchandise?.product;
    const lineDate = activeShipsFrom(product?.shipsFrom?.value, now);
    if (!lineDate || !product) continue;
    const title = product.title ?? '';
    if (!date || lineDate > date) {
      date = lineDate;
      titles = [title];
    } else if (lineDate === date && !titles.includes(title)) {
      titles.push(title);
    }
  }
  return date ? {date, label: formatShipsFrom(date, now), titles} : null;
}
