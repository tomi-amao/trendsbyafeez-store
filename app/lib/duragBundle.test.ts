import {describe, expect, it} from 'vitest';
import {
  duragBundleTotal,
  getDuragBundleProgress,
  isDuragProduct,
} from './duragBundle';

const durag = (quantity: number, unit = '15.0', total?: string, id = 'v1') => ({
  quantity,
  cost: {
    amountPerQuantity: {amount: unit},
    totalAmount: {amount: total ?? String(Number(unit) * quantity)},
  },
  merchandise: {id, product: {tags: ['DURAG', 'SS26']}},
});
const tee = {
  quantity: 4,
  cost: {amountPerQuantity: {amount: '30.0'}, totalAmount: {amount: '100.0'}},
  merchandise: {id: 'tee', product: {tags: ['TOPS']}},
};

describe('isDuragProduct', () => {
  it('matches the DURAG tag case-insensitively', () => {
    expect(isDuragProduct({tags: ['durag']})).toBe(true);
    expect(isDuragProduct({tags: ['TOPS']})).toBe(false);
    expect(isDuragProduct({tags: null})).toBe(false);
    expect(isDuragProduct(undefined)).toBe(false);
  });
});

describe('duragBundleTotal', () => {
  it('prices the bundle at £10 each', () => {
    expect(duragBundleTotal()).toBe('30.00');
    expect(duragBundleTotal(4)).toBe('40.00');
  });
});

describe('getDuragBundleProgress', () => {
  it('reports nothing for a cart without durags', () => {
    expect(getDuragBundleProgress([tee])).toEqual({
      count: 0,
      remaining: 3,
      unlocked: false,
      discountApplied: false,
      variantId: null,
      paidPerUnit: 0,
    });
    expect(getDuragBundleProgress(undefined).count).toBe(0);
  });

  it('counts how many more durags are needed', () => {
    const progress = getDuragBundleProgress([durag(1), tee]);
    expect(progress).toMatchObject({count: 1, remaining: 2, unlocked: false});
    expect(progress.variantId).toBe('v1');
  });

  it('sums durags across lines and ignores other products', () => {
    const progress = getDuragBundleProgress([
      durag(1, '15.0', undefined, 'a'),
      tee,
      durag(2, '15.0', undefined, 'b'),
    ]);
    expect(progress).toMatchObject({count: 3, remaining: 0, unlocked: true});
    expect(progress.variantId).toBe('a');
  });

  it('only flags the discount as applied when Shopify has reduced the total', () => {
    expect(getDuragBundleProgress([durag(3)]).discountApplied).toBe(false);
    expect(getDuragBundleProgress([durag(3, '15.0', '30.0')]).discountApplied).toBe(
      true,
    );
    expect(getDuragBundleProgress([durag(3, '15.0', '33.0')]).paidPerUnit).toBe(11);
  });
});
