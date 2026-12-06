import {describe, expect, it} from 'vitest';
import {CCH_CAP_HANDLE, CCH_PANT_HANDLE, getCchPairOffer} from './cchPair';

const line = (handle: string, quantity = 1) => ({
  quantity,
  merchandise: {product: {handle}},
});

describe('getCchPairOffer', () => {
  it('suggests nothing for an empty cart or unrelated items', () => {
    expect(getCchPairOffer(undefined).suggest).toBeNull();
    expect(getCchPairOffer([line('tee')]).suggest).toBeNull();
  });

  it('suggests the pant when only the cap is in the cart', () => {
    expect(getCchPairOffer([line(CCH_CAP_HANDLE)])).toEqual({
      caps: 1,
      pants: 0,
      suggest: 'pant',
    });
  });

  it('suggests the cap when only the pant is in the cart', () => {
    expect(getCchPairOffer([line(CCH_PANT_HANDLE)]).suggest).toBe('cap');
  });

  it('suggests nothing once every item is paired', () => {
    expect(
      getCchPairOffer([line(CCH_CAP_HANDLE), line(CCH_PANT_HANDLE)]).suggest,
    ).toBeNull();
  });

  it('counts pairs across lines (e.g. two pant sizes)', () => {
    expect(
      getCchPairOffer([
        line(CCH_CAP_HANDLE, 2),
        line(CCH_PANT_HANDLE),
        line(CCH_PANT_HANDLE),
      ]).suggest,
    ).toBeNull();
    expect(
      getCchPairOffer([line(CCH_CAP_HANDLE, 2), line(CCH_PANT_HANDLE)]).suggest,
    ).toBe('pant');
  });
});
