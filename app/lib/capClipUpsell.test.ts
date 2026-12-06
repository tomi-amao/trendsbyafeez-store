import {describe, expect, it} from 'vitest';
import {CAP_CLIP_HANDLE, getCapClipOffer} from './capClipUpsell';

const cap = (quantity: number, tags = ['CROWN', 'SS26']) => ({
  quantity,
  merchandise: {product: {handle: 'incognito-crown-camo-cch', tags}},
});
const clip = (quantity: number) => ({
  quantity,
  merchandise: {product: {handle: CAP_CLIP_HANDLE, tags: ['NEW ARRIVAL']}},
});
const tee = {quantity: 2, merchandise: {product: {handle: 'tee', tags: ['TOPS']}}};

describe('getCapClipOffer', () => {
  it('is not eligible for an empty or missing cart', () => {
    expect(getCapClipOffer(undefined).eligible).toBe(false);
    expect(getCapClipOffer([]).eligible).toBe(false);
  });

  it('is not eligible without a CROWN-tagged product', () => {
    expect(getCapClipOffer([tee]).eligible).toBe(false);
  });

  it('is eligible when a cap is in the cart without a clip', () => {
    expect(getCapClipOffer([cap(1), tee])).toEqual({
      capCount: 1,
      clipCount: 0,
      eligible: true,
    });
  });

  it('matches the tag case-insensitively', () => {
    expect(getCapClipOffer([cap(1, ['crown'])]).eligible).toBe(true);
  });

  it('allows one clip per cap', () => {
    expect(getCapClipOffer([cap(2), clip(1)]).eligible).toBe(true);
    expect(getCapClipOffer([cap(2), clip(2)]).eligible).toBe(false);
    expect(getCapClipOffer([cap(1), clip(3)]).eligible).toBe(false);
  });

  it('sums quantities across multiple cap lines', () => {
    expect(getCapClipOffer([cap(1), cap(1), clip(1)])).toEqual({
      capCount: 2,
      clipCount: 1,
      eligible: true,
    });
  });
});
