export type HeroSlot = {filename: string; position?: string} | null;

type HeroConfig = {desktop: HeroSlot; mobile: HeroSlot};

/**
 * Picks the landing page hero media for this request.
 *
 * If HERO_DESKTOP_FILENAME or HERO_MOBILE_FILENAME is set, the environment
 * fully replaces the defaults:
 *   - HERO_DESKTOP_FILENAME        desktop file (screens 768px and wider)
 *   - HERO_MOBILE_FILENAME         mobile file; leave unset to reuse desktop everywhere
 *   - HERO_*_POSITION (optional)   CSS object-position, e.g. "center top"
 * Filenames are matched against Shopify admin → Content → Files.
 * If neither filename is set, `defaults` are used unchanged.
 */
export function resolveHeroConfig(
  env: Record<string, string | undefined> | undefined,
  defaults: HeroConfig,
): HeroConfig {
  const read = (key: string) => env?.[key]?.trim() || undefined;
  const desktopFile = read('HERO_DESKTOP_FILENAME');
  const mobileFile = read('HERO_MOBILE_FILENAME');

  if (!desktopFile && !mobileFile) return defaults;

  return {
    desktop: desktopFile
      ? {filename: desktopFile, position: read('HERO_DESKTOP_POSITION')}
      : null,
    mobile: mobileFile
      ? {filename: mobileFile, position: read('HERO_MOBILE_POSITION')}
      : null,
  };
}
