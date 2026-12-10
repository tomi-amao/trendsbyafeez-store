/**
 * Collaboration products — tagged COLLAB, with product metafields:
 *   custom.collab_partner  e.g. "COCO CREATIVE HOUSE"
 *   custom.collab_color    e.g. "#B4471F" (the collab's accent, dark enough to read on white)
 *   custom.collab_tag      optional: exact corner-tag text, e.g. "TBA × BAPE"
 *
 * Product cards show a corner tag (collab_tag if set, otherwise "TBA × " + the
 * partner's initials, e.g. "TBA × CCH") and an accent-coloured partner line
 * ("TBA × COCO CREATIVE HOUSE"); the product page and quick view show the partner line.
 * A new collab needs only the tag and the partner/colour fields — no code change.
 */

export const COLLAB_TAG = 'COLLAB';
export const BRAND_SHORT = 'TBA';
/** Used when a collab has no (valid) colour set: the site's dark text colour. */
export const COLLAB_FALLBACK_COLOR = '#111111';

type CollabProduct = {
  tags?: string[] | null;
  collabPartner?: {value?: string | null} | null;
  collabColor?: {value?: string | null} | null;
  collabTag?: {value?: string | null} | null;
};

export type Collab = {
  /** "COCO CREATIVE HOUSE" */
  partner: string;
  /** Corner tag: collab_tag if set, else "TBA × CCH" (initials, or the name if one word). */
  tag: string;
  /** Partner line: "TBA × COCO CREATIVE HOUSE" */
  line: string;
  /** Accent colour as #RRGGBB. */
  color: string;
};

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/** "COCO CREATIVE HOUSE" → "CCH"; "NIKE" → "NIKE". */
export function collabShortName(partner: string): string {
  const words = partner.trim().split(/\s+/).filter(Boolean);
  if (words.length <= 1) return (words[0] ?? '').toUpperCase();
  return words.map((word) => word[0]).join('').toUpperCase();
}

export function getCollab(product: CollabProduct | null | undefined): Collab | null {
  const isCollab = (product?.tags ?? []).some(
    (tag) => tag.toUpperCase() === COLLAB_TAG,
  );
  const partner = product?.collabPartner?.value?.trim().toUpperCase();
  if (!isCollab || !partner) return null;

  const rawColor = product?.collabColor?.value?.trim() ?? '';
  return {
    partner,
    tag:
      product?.collabTag?.value?.trim() ||
      `${BRAND_SHORT} × ${collabShortName(partner)}`,
    line: `${BRAND_SHORT} × ${partner}`,
    color: HEX_COLOR.test(rawColor) ? rawColor.toUpperCase() : COLLAB_FALLBACK_COLOR,
  };
}
