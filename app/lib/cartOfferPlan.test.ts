import {describe, expect, it} from 'vitest';
import {planCartOffers} from './cartOfferPlan';
import {CAP_CLIP_HANDLE} from './completeTheSet';
import {PAIR_PANT_HANDLE} from './pantPair';

const line = (handle: string, tags: string[], quantity = 1) => ({
  quantity,
  merchandise: {product: {handle, tags}},
});
const cchCap = (q = 1) => line('incognito-crown-camo-cch', ['CROWN'], q);
const otherCap = (q = 1) => line('incognito-crown-camo-green', ['CROWN'], q);
const pant = (q = 1) => line(PAIR_PANT_HANDLE, ['NEW ARRIVAL'], q);
const clip = (q = 1) => line(CAP_CLIP_HANDLE, [], q);
const durag = (q = 1) => line('wave-monogram-durag', ['DURAG'], q);

describe('planCartOffers', () => {
  it('suggests the pant and the set for a lone cap', () => {
    expect(planCartOffers([cchCap()])).toEqual({
      setCounts: {caps: 1, clips: 0, durags: 0},
      pairSuggest: 'pant',
    });
  });

  it('suggests a cap for a lone pant', () => {
    expect(planCartOffers([pant()]).pairSuggest).toBe('cap');
  });

  it('stops counting a cap towards the set once it is paired with a pant', () => {
    expect(planCartOffers([cchCap(), pant()])).toEqual({
      setCounts: {caps: 0, clips: 0, durags: 0},
      pairSuggest: null,
    });
  });

  it('does not suggest the pant when the cap is needed for a clip or durag deal', () => {
    expect(planCartOffers([cchCap(), clip()]).pairSuggest).toBeNull();
    expect(planCartOffers([cchCap(), durag()]).pairSuggest).toBeNull();
  });

  it('suggests the pant with a full set, because the clip (not the cap) unlocks the durag', () => {
    expect(planCartOffers([cchCap(), clip(), durag()]).pairSuggest).toBe('pant');
  });

  it('still suggests the pant when 3+ durags use the bundle instead of the cap', () => {
    expect(planCartOffers([cchCap(), durag(3)]).pairSuggest).toBe('pant');
  });

  it('lets a second cap carry the set so one cap stays free for the pant', () => {
    expect(planCartOffers([cchCap(), otherCap(), clip()]).pairSuggest).toBe('pant');
    expect(planCartOffers([cchCap(), otherCap(), clip(), durag()]).pairSuggest).toBe(
      'pant',
    );
  });

  it('keeps the other caps available for the set when a pair is in the cart', () => {
    expect(planCartOffers([cchCap(), pant(), otherCap()]).setCounts.caps).toBe(1);
  });

  it('pairs the pant with any cap, not just the CCH one', () => {
    expect(planCartOffers([otherCap()]).pairSuggest).toBe('pant');
    expect(planCartOffers([otherCap(), pant()])).toEqual({
      setCounts: {caps: 0, clips: 0, durags: 0},
      pairSuggest: null,
    });
  });

  it('handles an empty cart', () => {
    expect(planCartOffers(undefined)).toEqual({
      setCounts: {caps: 0, clips: 0, durags: 0},
      pairSuggest: null,
    });
  });
});
