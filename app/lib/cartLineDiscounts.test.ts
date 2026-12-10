import {describe, expect, it} from 'vitest';
import {getLineDiscounts} from './cartLineDiscounts';

const money = (amount: string) => ({amount, currencyCode: 'GBP'});
const line = (
  subtotal: string,
  total: string,
  allocations: Array<{amount: string; title?: string; code?: string}> = [],
) => ({
  cost: {subtotalAmount: money(subtotal), totalAmount: money(total)},
  discountAllocations: allocations.map((a) => ({
    discountedAmount: money(a.amount),
    title: a.title,
    code: a.code,
  })),
});

describe('getLineDiscounts', () => {
  it('shows nothing for an undiscounted line', () => {
    expect(getLineDiscounts(line('48.0', '48.0'))).toEqual({original: null, discounts: []});
    expect(getLineDiscounts(undefined)).toEqual({original: null, discounts: []});
  });

  it('strikes through the original price and names the discount', () => {
    expect(
      getLineDiscounts(line('48.0', '43.0', [{amount: '5.0', title: 'Cap + cargo pant pair'}])),
    ).toEqual({original: 48, discounts: [{label: 'Cap + cargo pant pair', amount: 5}]});
  });

  it('lists several discounts on one line, largest first', () => {
    // 3 durags: one at £7 (full set, −£8) and two at £10 (bundle, −£5 each)
    expect(
      getLineDiscounts(
        line('45.0', '27.0', [
          {amount: '10.0', title: 'Durag Bundle Discount'},
          {amount: '8.0', title: 'Full set: cap + clip + durag'},
        ]),
      ),
    ).toEqual({
      original: 45,
      discounts: [
        {label: 'Durag Bundle Discount', amount: 10},
        {label: 'Full set: cap + clip + durag', amount: 8},
      ],
    });
  });

  it('merges repeated allocations of the same discount', () => {
    expect(
      getLineDiscounts(
        line('96.0', '86.0', [
          {amount: '5.0', title: 'Cap + cargo pant pair'},
          {amount: '5.0', title: 'Cap + cargo pant pair'},
        ]),
      ).discounts,
    ).toEqual([{label: 'Cap + cargo pant pair', amount: 10}]);
  });

  it('ignores zero-value allocations and labels code discounts by their code', () => {
    expect(
      getLineDiscounts(
        line('20.0', '18.0', [
          {amount: '0.0', title: 'Full set: cap + clip + durag'},
          {amount: '2.0', code: 'WELCOME10'},
        ]),
      ).discounts,
    ).toEqual([{label: 'WELCOME10', amount: 2}]);
  });

  it('handles optimistic lines that have no cost yet', () => {
    expect(getLineDiscounts({cost: null, discountAllocations: null})).toEqual({
      original: null,
      discounts: [],
    });
  });
});
