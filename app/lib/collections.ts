/**
 * Shop navigation shared by the header SHOP dropdown and the footer Shop column.
 *
 * The list (and its order) comes from the items nested under "Shop" in the
 * Shopify main menu (Content → Menus → Main menu): drag them to reorder, add
 * or remove them to change what's listed. If "Shop" has no nested items, every
 * collection is listed A–Z instead, minus HIDDEN_NAV_COLLECTIONS.
 */

/** Collections left out of the A–Z fallback list (e.g. Shopify's default "Home page" collection). */
export const HIDDEN_NAV_COLLECTIONS = ['frontpage'];

export type ShopNavLink = {id: string; title: string; to: string};

type MenuItemLike = {
  id: string;
  title: string;
  url?: string | null;
  items?: MenuItemLike[] | null;
};
type MenuLike = {items: MenuItemLike[]} | null | undefined;
type CollectionLike = {id: string; handle: string; title: string};
type Domains = {publicStoreDomain: string; primaryDomainUrl: string};

export function navCollections<T extends {handle: string}>(
  collections: T[] | null | undefined,
): T[] {
  return (collections ?? []).filter((c) => !HIDDEN_NAV_COLLECTIONS.includes(c.handle));
}

/** Menu URLs on the shop's own domains become on-site paths; other URLs are left as-is. */
export function toSitePath(url: string, {publicStoreDomain, primaryDomainUrl}: Domains): string {
  const isOwnDomain =
    url.includes('myshopify.com') ||
    (publicStoreDomain && url.includes(publicStoreDomain)) ||
    (primaryDomainUrl && url.includes(primaryDomainUrl));
  if (!isOwnDomain) return url;
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
}

function findShopItem(menu: MenuLike): MenuItemLike | undefined {
  return menu?.items.find((item) => item.title.trim().toLowerCase() === 'shop');
}

/** Where SHOP links to: the menu's "Shop" item, else all products. */
export function getShopUrl(menu: MenuLike, domains: Domains): string {
  const url = findShopItem(menu)?.url;
  return url ? toSitePath(url, domains) : '/collections/all';
}

/** The ordered list of links shown under SHOP (header dropdown and footer). */
export function getShopNavLinks(
  menu: MenuLike,
  collections: CollectionLike[] | null | undefined,
  domains: Domains,
): ShopNavLink[] {
  const children = (findShopItem(menu)?.items ?? []).filter((item) => item.url);
  if (children.length) {
    return children.map((item) => ({
      id: item.id,
      title: item.title,
      to: toSitePath(item.url!, domains),
    }));
  }

  return navCollections(collections).map((collection) => ({
    id: collection.id,
    title: collection.title,
    to: `/collections/${collection.handle}`,
  }));
}
