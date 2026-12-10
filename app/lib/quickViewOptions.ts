type QvOption = {name: string; optionValues: Array<{name: string}>};
type QvVariant = {
  availableForSale: boolean;
  selectedOptions: Array<{name: string; value: string}>;
};

/**
 * Options quick view opens with: those of the first in-stock variant, so a product
 * whose first size is sold out doesn't open showing "Sold out". If every variant is
 * sold out, fall back to each option's first value.
 */
export function initialQuickViewOptions(product: {
  options: QvOption[];
  variants: {nodes: QvVariant[]};
}): Record<string, string> {
  const firstAvailable = product.variants.nodes.find((v) => v.availableForSale);
  if (firstAvailable) {
    return Object.fromEntries(
      firstAvailable.selectedOptions.map((o) => [o.name, o.value]),
    );
  }
  const initial: Record<string, string> = {};
  for (const option of product.options) {
    if (option.optionValues.length > 0) initial[option.name] = option.optionValues[0].name;
  }
  return initial;
}
