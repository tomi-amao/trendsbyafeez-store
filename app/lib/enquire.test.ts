import {describe, expect, it} from 'vitest';
import {isEnquireProduct} from './enquire';

describe('isEnquireProduct', () => {
  it('matches the enquire tag in any case, ignoring spaces', () => {
    expect(isEnquireProduct(['enquire'])).toBe(true);
    expect(isEnquireProduct(['SS27', ' Enquire '])).toBe(true);
  });

  it('does not match other tags or missing tags', () => {
    expect(isEnquireProduct(['enquiries', 'preorder'])).toBe(false);
    expect(isEnquireProduct([])).toBe(false);
    expect(isEnquireProduct(null)).toBe(false);
    expect(isEnquireProduct(undefined)).toBe(false);
  });
});

describe('showPriceOnRequest', () => {
  it('replaces a zero or missing price on enquire products', async () => {
    const {showPriceOnRequest} = await import('./enquire');
    expect(showPriceOnRequest(true, {amount: '0.0'})).toBe(true);
    expect(showPriceOnRequest(true, null)).toBe(true);
  });

  it('keeps real prices, and never applies to normal products', async () => {
    const {showPriceOnRequest} = await import('./enquire');
    expect(showPriceOnRequest(true, {amount: '850.0'})).toBe(false);
    expect(showPriceOnRequest(false, {amount: '0.0'})).toBe(false);
  });
});
