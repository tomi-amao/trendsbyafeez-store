import {describe, expect, it} from 'vitest';
import {getHiddenProductTagsUpper, productHasHiddenTag} from './hiddenTags';

describe('getHiddenProductTagsUpper', () => {
  it('returns an empty list when the env var is missing or blank', () => {
    expect(getHiddenProductTagsUpper(undefined)).toEqual([]);
    expect(getHiddenProductTagsUpper({})).toEqual([]);
    expect(getHiddenProductTagsUpper({EXCLUDED_PRODUCT_TAGS: ' , '})).toEqual([]);
  });

  it('splits, trims and uppercases tags', () => {
    expect(
      getHiddenProductTagsUpper({EXCLUDED_PRODUCT_TAGS: 'draft, Hidden ,'}),
    ).toEqual(['DRAFT', 'HIDDEN']);
  });
});

describe('productHasHiddenTag', () => {
  it('matches tags case-insensitively', () => {
    expect(productHasHiddenTag({tags: ['Draft']}, ['DRAFT'])).toBe(true);
  });

  it('returns false when no tag matches', () => {
    expect(productHasHiddenTag({tags: ['SS26']}, ['DRAFT'])).toBe(false);
  });

  it('returns false when there are no hidden tags or no product tags', () => {
    expect(productHasHiddenTag({tags: ['DRAFT']}, [])).toBe(false);
    expect(productHasHiddenTag({tags: null}, ['DRAFT'])).toBe(false);
    expect(productHasHiddenTag({}, ['DRAFT'])).toBe(false);
  });
});
