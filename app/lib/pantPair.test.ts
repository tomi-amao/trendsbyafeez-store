import {describe, expect, it} from 'vitest';
import {CAP_CLIP_HANDLE} from './completeTheSet';
import {getPantPairOffer, PAIR_PANT_HANDLE} from './pantPair';

const line = (handle: string, tags: string[], quantity = 1) => ({
  quantity,
  merchandise: {product: {handle, tags}},
});
const cchCap = (q = 1) => line('incognito-crown-camo-cch', ['CROWN'], q);
const redCap = (q = 1) => line('incognito-crown-camo-red', ['CROWN'], q);
const pant = (q = 1) => line(PAIR_PANT_HANDLE, ['NEW ARRIVAL'], q);

describe('getPantPairOffer', () => {
  it('suggests nothing for an empty cart or unrelated items', () => {
    expect(getPantPairOffer(undefined).suggest).toBeNull();
    expect(getPantPairOffer([line('tee', ['TOPS'])]).suggest).toBeNull();
  });

  it('suggests the pant for any cap, not just the CCH one', () => {
    expect(getPantPairOffer([redCap()])).toEqual({caps: 1, pants: 0, suggest: 'pant'});
    expect(getPantPairOffer([cchCap()]).suggest).toBe('pant');
  });

  it('suggests a cap when only the pant is in the cart', () => {
    expect(getPantPairOffer([pant()]).suggest).toBe('cap');
  });

  it('suggests nothing once every pant has a cap', () => {
    expect(getPantPairOffer([redCap(), pant()]).suggest).toBeNull();
  });

  it('counts mixed caps and pant sizes across lines', () => {
    expect(getPantPairOffer([cchCap(), redCap(), pant(), pant()]).suggest).toBeNull();
    expect(getPantPairOffer([cchCap(), redCap(), pant()]).suggest).toBe('pant');
  });

  it('does not count the clip as a cap', () => {
    expect(getPantPairOffer([line(CAP_CLIP_HANDLE, ['CROWN']), pant()]).suggest).toBe(
      'cap',
    );
  });
});
