import {describe, expect, it} from 'vitest';
import {
  CAP_CLIP_HANDLE,
  capsNeededForSet,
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

  it('gives clip + durag the full-set price even without a cap (accepted in Shopify)', () => {
    expect(cost(0, 1, 1)).toBe(15);
  });

  it('charges full price for a lone clip or durag without a cap', () => {
    expect(cost(0, 1, 0)).toBe(8);
    expect(cost(0, 0, 1)).toBe(15);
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

  it('prices extra full sets without needing extra caps', () => {
    expect(cost(1, 2, 2)).toBe(30);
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

describe('capsNeededForSet', () => {
  const need = (clips: number, durags: number) =>
    capsNeededForSet({caps: 0, clips, durags});

  it('needs a cap for each clip or durag that is not part of a full set', () => {
    expect(need(1, 0)).toBe(1);
    expect(need(0, 1)).toBe(1);
    expect(need(2, 1)).toBe(1);
  });

  it('needs no cap for full sets or 3+ durags', () => {
    expect(need(1, 1)).toBe(0);
    expect(need(0, 3)).toBe(0);
    expect(need(1, 3)).toBe(0);
  });
});

describe('estimateSetCost matches live Shopify carts', () => {
  // Clip + durag spend (caps excluded) observed in real carts on the live discounts
  const verified: Array<[string, number, number, number, number]> = [
    ['cap + clip', 1, 1, 0, 5],
    ['cap + durag', 1, 0, 1, 12],
    ['cap + clip + durag', 1, 1, 1, 15],
    ['clip + durag, no cap', 0, 1, 1, 15],
    ['cap + 3 durags', 1, 0, 3, 30],
    ['cap + clip + 3 durags', 1, 1, 3, 35],
    ['cap + 2 clips', 1, 2, 0, 13],
    ['cap + 2 durags', 1, 0, 2, 27],
    ['2 caps + 2 durags', 2, 0, 2, 24],
    ['2 caps + durag', 2, 0, 1, 12],
    ['2 caps + 2 clips + 2 durags', 2, 2, 2, 30],
    ['2 caps + clip + durag', 2, 1, 1, 15],
    ['3 caps + clip + durag', 3, 1, 1, 15],
  ];
  it.each(verified)('%s', (_name, caps, clips, durags, total) => {
    expect(estimateSetCost({caps, clips, durags}, list)).toBe(total);
  });
});
