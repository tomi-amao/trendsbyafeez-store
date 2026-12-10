import {describe, expect, it} from 'vitest';
import {initialQuickViewOptions} from './quickViewOptions';

const sizes = ['S', 'M', 'L'];
const product = (available: boolean[]) => ({
  options: [{name: 'Size', optionValues: sizes.map((name) => ({name}))}],
  variants: {
    nodes: sizes.map((value, i) => ({
      availableForSale: available[i],
      selectedOptions: [{name: 'Size', value}],
    })),
  },
});

describe('initialQuickViewOptions', () => {
  it('opens on the first size when it is in stock', () => {
    expect(initialQuickViewOptions(product([true, true, true]))).toEqual({Size: 'S'});
  });

  it('skips sold-out sizes and opens on the first one in stock', () => {
    expect(initialQuickViewOptions(product([false, true, true]))).toEqual({Size: 'M'});
    expect(initialQuickViewOptions(product([false, false, true]))).toEqual({Size: 'L'});
  });

  it('falls back to the first size when everything is sold out', () => {
    expect(initialQuickViewOptions(product([false, false, false]))).toEqual({Size: 'S'});
  });

  it('uses every option of the in-stock variant (e.g. colour and size)', () => {
    expect(
      initialQuickViewOptions({
        options: [
          {name: 'Colour', optionValues: [{name: 'Black'}, {name: 'Red'}]},
          {name: 'Size', optionValues: [{name: 'S'}, {name: 'M'}]},
        ],
        variants: {
          nodes: [
            {availableForSale: false, selectedOptions: [{name: 'Colour', value: 'Black'}, {name: 'Size', value: 'S'}]},
            {availableForSale: true, selectedOptions: [{name: 'Colour', value: 'Red'}, {name: 'Size', value: 'M'}]},
          ],
        },
      }),
    ).toEqual({Colour: 'Red', Size: 'M'});
  });
});
