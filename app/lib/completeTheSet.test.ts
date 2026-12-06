import {describe, expect, it} from 'vitest';
import {
  CAP_CLIP_HANDLE,
  countSetItems,
  estimateSetCost,
  getCompleteTheSetOffer,
} from './completeTheSet';

const list = {clip: 8, durag: 15};
const line = (quantity: number, handle: string, tags: string[]) => ({
  quantity,
  merchandise: {product: {handle, tags}},
});
const cap = (q = 1) => line(q, 'incognito-crown-camo-cch', ['CROWN']);
const clip = (q = 1) => line(q, CAP_CLIP_HANDLE, ['NEW ARRIVAL']);
const durag = (q = 1) => line(q, 'wave-monogram-durag', ['DURAG']);
const pant = line(1, 'transit-cargo-pant-cch', ['NEW ARRIVAL']);

describe('countSetItems', () => {
  it('counts caps, clips and durags and ignores everything else', () => {
    expect(countSetItems([cap(2), clip(), durag(3), pant])).toEqual({
      caps: 2,
      clips: 1,
      durags: 3,
    });
    expect(countSetItems(undefined)).toEqual({caps: 0, clips: 0, durags: 0});
  });

  it('matches the CROWN tag case-insensitively', () => {
    expect(countSetItems([line(1, 'x', ['crown'])]).caps).toBe(1);
  });
});

describe('estimateSetCost', () => {
  const cost = (caps: number, clips: number, durags: number) =>
    estimateSetCost({caps, clips, durags}, list);

  it('charges full price without a cap', () => {
    expect(cost(0, 1, 1)).toBe(23);
  });

  it('prices the clip at £5 and the durag at £12 with a cap', () => {
    expect(cost(1, 1, 0)).toBe(5);
    expect(cost(1, 0, 1)).toBe(12);
  });

  it('prices the full set at £15 (clip £5 + durag £10)', () => {
    expect(cost(1, 1, 1)).toBe(15);
  });

  it('gives one clip and one durag per cap', () => {
    expect(cost(1, 2, 0)).toBe(13);
    expect(cost(1, 0, 2)).toBe(27);
    expect(cost(2, 2, 2)).toBe(30);
  });

  it('uses the 3+ durag bundle price when it is lower', () => {
    expect(cost(0, 0, 3)).toBe(30);
    expect(cost(1, 0, 3)).toBe(30);
    expect(cost(1, 1, 3)).toBe(35);
  });
});

describe('getCompleteTheSetOffer', () => {
  const offer = (caps: number, clips: number, durags: number) =>
    getCompleteTheSetOffer({caps, clips, durags}, list);

  it('offers nothing without a cap', () => {
    const o = offer(0, 0, 1);
    expect(o.clip.show).toBe(false);
    expect(o.durag.show).toBe(false);
  });

  it('offers the clip for £5 and the durag for £12 with just a cap', () => {
    expect(offer(1, 0, 0)).toEqual({
      clip: {show: true, addPrice: 5},
      durag: {show: true, addPrice: 12},
    });
  });

  it('offers the durag for £10 when the cap and clip are in', () => {
    expect(offer(1, 1, 0)).toEqual({
      clip: {show: false, addPrice: 8},
      durag: {show: true, addPrice: 10},
    });
  });

  it('offers the clip for +£3 when the cap and durag are in', () => {
    expect(offer(1, 0, 1).clip).toEqual({show: true, addPrice: 3});
    expect(offer(1, 0, 1).durag.show).toBe(false);
  });

  it('offers nothing once the set is complete', () => {
    const o = offer(1, 1, 1);
    expect(o.clip.show).toBe(false);
    expect(o.durag.show).toBe(false);
  });

  it('keeps offering per extra cap (second cap starts from the cap-only prices)', () => {
    expect(offer(2, 1, 1)).toEqual({
      clip: {show: true, addPrice: 5},
      durag: {show: true, addPrice: 12},
    });
  });
});
