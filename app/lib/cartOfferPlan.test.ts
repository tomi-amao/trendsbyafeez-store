import {describe, expect, it} from 'vitest';
import {planCartOffers} from './cartOfferPlan';
import {CAP_CLIP_HANDLE} from './completeTheSet';
import {CCH_CAP_HANDLE, CCH_PANT_HANDLE} from './cchPair';

const line = (handle: string, tags: string[], quantity = 1) => ({
  quantity,
  merchandise: {product: {handle, tags}},
});
const cchCap = (q = 1) => line(CCH_CAP_HANDLE, ['CROWN'], q);
const otherCap = (q = 1) => line('incognito-crown-camo-green', ['CROWN'], q);
const pant = (q = 1) => line(CCH_PANT_HANDLE, ['NEW ARRIVAL'], q);
const clip = (q = 1) => line(CAP_CLIP_HANDLE, [], q);
const durag = (q = 1) => line('wave-monogram-durag', ['DURAG'], q);

describe('planCartOffers', () => {
  it('suggests the pant and the set for a lone CCH cap', () => {
    expect(planCartOffers([cchCap()])).toEqual({
      setCounts: {caps: 1, clips: 0, durags: 0},
      cchSuggest: 'pant',
    });
  });

  it('suggests the CCH cap for a lone pant', () => {
    expect(planCartOffers([pant()]).cchSuggest).toBe('cap');
  });

  it('stops counting a CCH cap towards the set once it is paired with a pant', () => {
    expect(planCartOffers([cchCap(), pant()])).toEqual({
      setCounts: {caps: 0, clips: 0, durags: 0},
      cchSuggest: null,
    });
  });

  it('does not suggest the pant when the CCH cap is needed for a clip or durag deal', () => {
    expect(planCartOffers([cchCap(), clip()]).cchSuggest).toBeNull();
    expect(planCartOffers([cchCap(), durag()]).cchSuggest).toBeNull();
  });

  it('suggests the pant with a full set, because the clip (not the cap) unlocks the durag', () => {
    expect(planCartOffers([cchCap(), clip(), durag()]).cchSuggest).toBe('pant');
  });

  it('still suggests the pant when 3+ durags use the bundle instead of the cap', () => {
    expect(planCartOffers([cchCap(), durag(3)]).cchSuggest).toBe('pant');
  });

  it('lets another cap carry the set so the CCH cap stays free for the pant', () => {
    expect(planCartOffers([cchCap(), otherCap(), clip()]).cchSuggest).toBe('pant');
    expect(planCartOffers([cchCap(), otherCap(), clip(), durag()]).cchSuggest).toBe(
      'pant',
    );
  });

  it('keeps the other caps available for the set when a CCH pair is in the cart', () => {
    expect(planCartOffers([cchCap(), pant(), otherCap()]).setCounts.caps).toBe(1);
  });

  it('handles an empty cart', () => {
    expect(planCartOffers(undefined)).toEqual({
      setCounts: {caps: 0, clips: 0, durags: 0},
      cchSuggest: null,
    });
  });
});
