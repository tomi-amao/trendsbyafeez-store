import {describe, expect, it} from 'vitest';
import {
  activeShipsFrom,
  formatShipsFrom,
  getCartShipsFrom,
  shipsFromAttributes,
  todayInUk,
} from './shipsFrom';

// 6 December 2026, mid-morning UK time
const now = new Date('2026-12-06T10:00:00Z');

describe('todayInUk', () => {
  it('uses UK time, not UTC, around midnight', () => {
    // 23:30 UTC on 30 June is 00:30 on 1 July in London (BST)
    expect(todayInUk(new Date('2026-06-30T23:30:00Z'))).toBe('2026-07-01');
  });
});

describe('activeShipsFrom', () => {
  it('returns a future date', () => {
    expect(activeShipsFrom('2026-12-11', now)).toBe('2026-12-11');
  });

  it('hides the date on the day itself and afterwards', () => {
    expect(activeShipsFrom('2026-12-06', now)).toBeNull();
    expect(activeShipsFrom('2026-12-01', now)).toBeNull();
  });

  it('ignores missing or malformed values', () => {
    expect(activeShipsFrom(null, now)).toBeNull();
    expect(activeShipsFrom('', now)).toBeNull();
    expect(activeShipsFrom('11 December', now)).toBeNull();
  });
});

describe('formatShipsFrom', () => {
  it('formats a date this year as "11 December"', () => {
    expect(formatShipsFrom('2026-12-11', now)).toBe('11 December');
  });

  it('adds the year for a date in another year', () => {
    expect(formatShipsFrom('2027-01-08', now)).toBe('8 January 2027');
  });
});

describe('shipsFromAttributes', () => {
  it('adds a "Ships from" line attribute for an active date', () => {
    expect(shipsFromAttributes('2026-12-11', now)).toEqual([
      {key: 'Ships from', value: '11 December'},
    ]);
  });

  it('adds nothing once the date has passed', () => {
    expect(shipsFromAttributes('2026-12-01', now)).toEqual([]);
    expect(shipsFromAttributes(undefined, now)).toEqual([]);
  });
});

describe('getCartShipsFrom', () => {
  const line = (title: string, value?: string) => ({
    merchandise: {product: {title, shipsFrom: value ? {value} : null}},
  });

  it('is null when nothing in the cart is held back', () => {
    expect(getCartShipsFrom([line('Tee')], now)).toBeNull();
    expect(getCartShipsFrom(undefined, now)).toBeNull();
  });

  it('holds the whole order to the held-back item', () => {
    expect(
      getCartShipsFrom([line('Tee'), line('TRANSIT CARGO PANT CCH', '2026-12-11')], now),
    ).toEqual({
      date: '2026-12-11',
      label: '11 December',
      titles: ['TRANSIT CARGO PANT CCH'],
    });
  });

  it('uses the latest date when several items are held back', () => {
    const result = getCartShipsFrom(
      [line('A', '2026-12-11'), line('B', '2026-12-18'), line('C', '2026-12-18')],
      now,
    );
    expect(result).toEqual({date: '2026-12-18', label: '18 December', titles: ['B', 'C']});
  });

  it('lists a product once even with several sizes in the cart', () => {
    expect(
      getCartShipsFrom([line('Pant', '2026-12-11'), line('Pant', '2026-12-11')], now)
        ?.titles,
    ).toEqual(['Pant']);
  });

  it('ignores dates that have passed', () => {
    expect(getCartShipsFrom([line('Pant', '2026-12-01')], now)).toBeNull();
  });
});
