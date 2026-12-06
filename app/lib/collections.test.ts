import {describe, expect, it} from 'vitest';
import {getShopNavLinks, getShopUrl, toSitePath} from './collections';

const DOMAINS = {
  publicStoreDomain: 'shop.myshopify.com',
  primaryDomainUrl: 'https://trendsbyafeez.com',
};

const COLLECTIONS = [
  {id: 'c1', handle: 'accessories', title: 'ACCESSORIES'},
  {id: 'c2', handle: 'frontpage', title: 'Home page'},
  {id: 'c3', handle: 'tops', title: 'TOPS'},
];

const menuWithShop = (items: Array<{id: string; title: string; url: string | null}>) => ({
  items: [
    {id: 'm1', title: 'Home', url: 'https://trendsbyafeez.com/', items: []},
    {id: 'm2', title: 'Shop', url: 'https://trendsbyafeez.com/collections/all', items},
  ],
});

describe('toSitePath', () => {
  it('turns shop-domain URLs into paths and leaves other URLs alone', () => {
    expect(toSitePath('https://trendsbyafeez.com/collections/tops', DOMAINS)).toBe('/collections/tops');
    expect(toSitePath('https://shop.myshopify.com/collections/tops', DOMAINS)).toBe('/collections/tops');
    expect(toSitePath('https://instagram.com/x', DOMAINS)).toBe('https://instagram.com/x');
  });
});

describe('getShopUrl', () => {
  it("uses the menu's Shop item, falling back to all products", () => {
    expect(getShopUrl(menuWithShop([]), DOMAINS)).toBe('/collections/all');
    expect(getShopUrl({items: []}, DOMAINS)).toBe('/collections/all');
    expect(getShopUrl(null, DOMAINS)).toBe('/collections/all');
  });
});

describe('getShopNavLinks', () => {
  it("lists the Shop item's nested menu items in menu order", () => {
    const menu = menuWithShop([
      {id: 's1', title: 'New Arrivals', url: 'https://trendsbyafeez.com/collections/new-arrivals'},
      {id: 's2', title: 'Tops', url: 'https://trendsbyafeez.com/collections/tops'},
      {id: 's3', title: 'Broken', url: null},
    ]);
    expect(getShopNavLinks(menu, COLLECTIONS, DOMAINS)).toEqual([
      {id: 's1', title: 'New Arrivals', to: '/collections/new-arrivals'},
      {id: 's2', title: 'Tops', to: '/collections/tops'},
    ]);
  });

  it('falls back to all collections A–Z (minus hidden ones) when Shop has no nested items', () => {
    expect(getShopNavLinks(menuWithShop([]), COLLECTIONS, DOMAINS)).toEqual([
      {id: 'c1', title: 'ACCESSORIES', to: '/collections/accessories'},
      {id: 'c3', title: 'TOPS', to: '/collections/tops'},
    ]);
    expect(getShopNavLinks(null, COLLECTIONS, DOMAINS)).toHaveLength(2);
  });
});
