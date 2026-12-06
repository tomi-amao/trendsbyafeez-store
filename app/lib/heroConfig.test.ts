import {describe, expect, it} from 'vitest';
import {resolveHeroConfig} from './heroConfig';

const defaults = {
  desktop: {filename: 'DEFAULT_DESKTOP', position: 'center top'},
  mobile: {filename: 'DEFAULT_MOBILE'},
};

describe('resolveHeroConfig', () => {
  it('uses the code defaults when no hero env vars are set', () => {
    expect(resolveHeroConfig(undefined, defaults)).toBe(defaults);
    expect(resolveHeroConfig({}, defaults)).toBe(defaults);
    expect(
      resolveHeroConfig({HERO_DESKTOP_FILENAME: '  ', HERO_DESKTOP_POSITION: 'top'}, defaults),
    ).toBe(defaults);
  });

  it('uses env files and positions when set', () => {
    expect(
      resolveHeroConfig(
        {
          HERO_DESKTOP_FILENAME: 'SS27_DESKTOP',
          HERO_DESKTOP_POSITION: '50% 20%',
          HERO_MOBILE_FILENAME: ' SS27_MOBILE ',
        },
        defaults,
      ),
    ).toEqual({
      desktop: {filename: 'SS27_DESKTOP', position: '50% 20%'},
      mobile: {filename: 'SS27_MOBILE', position: undefined},
    });
  });

  it('reuses the desktop file on mobile when only the desktop env var is set', () => {
    expect(resolveHeroConfig({HERO_DESKTOP_FILENAME: 'SS27'}, defaults)).toEqual({
      desktop: {filename: 'SS27', position: undefined},
      mobile: null,
    });
  });
});
