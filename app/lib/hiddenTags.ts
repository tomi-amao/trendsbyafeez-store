/**
 * Products tagged with any tag listed in the EXCLUDED_PRODUCT_TAGS env var
 * (comma-separated, case-insensitive, e.g. "DRAFT,HIDDEN") are kept out of
 * storefront listings: collections, landing page, search and predictive search.
 */
export function getHiddenProductTagsUpper(
  env: Record<string, string | undefined> | undefined,
): string[] {
  return (env?.EXCLUDED_PRODUCT_TAGS ?? '')
    .split(',')
    .map((tag) => tag.trim().toUpperCase())
    .filter(Boolean);
}

export function productHasHiddenTag(
  product: {tags?: string[] | null},
  hiddenProductTagsUpper: string[],
): boolean {
  if (!hiddenProductTagsUpper.length) return false;

  const productTags = product.tags ?? [];
  if (!productTags.length) return false;

  const productTagSet = new Set(productTags.map((tag) => tag.toUpperCase()));
  return hiddenProductTagsUpper.some((tag) => productTagSet.has(tag));
}
