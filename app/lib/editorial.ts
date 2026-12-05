/**
 * Editorial images woven between products on collection pages, configured
 * per collection with metafields in Shopify admin (namespace `custom`):
 *
 *   custom.editorial_images    List of files  – pick the images (preferred)
 *   custom.editorial_prefix    Single line text – OR: use every image in
 *                              Content → Files whose name starts with this
 *   custom.editorial_interval  Integer – a tile after every N products (default 4)
 *   custom.editorial_link      URL or path – where tiles link (optional)
 *
 * A collection with neither images nor a prefix shows no editorial tiles.
 */

export type EditorialImage = {id: string; url: string; alt: string | null};

export type EditorialSettings = {
  /** Images picked in the collection's `editorial_images` metafield. */
  pickedImages: EditorialImage[];
  /** Filename prefix from `editorial_prefix`, used when no images are picked. */
  filenamePrefix: string | null;
  interval: number;
  link: string | null;
};

export const DEFAULT_EDITORIAL_INTERVAL = 4;
const MIN_INTERVAL = 2;
const MAX_INTERVAL = 24;

type MetafieldValue = {value?: string | null} | null | undefined;

type PickedImagesMetafield =
  | {
      references?: {
        nodes: Array<
          | {
              __typename?: string;
              id?: string;
              image?: {url: string; altText?: string | null} | null;
            }
          | Record<string, unknown>
        >;
      } | null;
    }
  | null
  | undefined;

export type CollectionEditorialMetafields = {
  editorialImages?: PickedImagesMetafield;
  editorialPrefix?: MetafieldValue;
  editorialInterval?: MetafieldValue;
  editorialLink?: MetafieldValue;
};

function parseInterval(value: string | null | undefined): number {
  const n = Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(n)) return DEFAULT_EDITORIAL_INTERVAL;
  return Math.min(MAX_INTERVAL, Math.max(MIN_INTERVAL, n));
}

/** Only on-site paths or http(s) URLs are allowed as tile links. */
function parseLink(value: string | null | undefined): string | null {
  const link = String(value ?? '').trim();
  if (!link) return null;
  if (link.startsWith('/') && !link.startsWith('//')) return link;
  if (/^https?:\/\//i.test(link)) return link;
  return null;
}

export function readEditorialSettings(
  collection: CollectionEditorialMetafields,
): EditorialSettings {
  const pickedImages: EditorialImage[] = [];
  for (const node of collection.editorialImages?.references?.nodes ?? []) {
    const image = (node as {image?: {url: string; altText?: string | null} | null}).image;
    const id = (node as {id?: string}).id;
    if (image?.url && id) {
      pickedImages.push({id, url: image.url, alt: image.altText ?? null});
    }
  }

  const prefix = String(collection.editorialPrefix?.value ?? '').trim();

  return {
    pickedImages,
    filenamePrefix: prefix || null,
    interval: parseInterval(collection.editorialInterval?.value),
    link: parseLink(collection.editorialLink?.value),
  };
}

export type GridItem<P> =
  | {type: 'product'; product: P; index: number}
  | {type: 'editorial'; editorialIndex: number};

/**
 * Inserts an editorial slot after every `interval` products, never at the
 * very start or end of the grid. With no images, returns just the products.
 */
export function weaveEditorial<P>(
  products: P[],
  imageCount: number,
  interval: number,
): Array<GridItem<P>> {
  const items: Array<GridItem<P>> = [];
  let editorialIndex = 0;
  products.forEach((product, index) => {
    if (imageCount > 0 && index > 0 && index % interval === 0) {
      items.push({type: 'editorial', editorialIndex});
      editorialIndex++;
    }
    items.push({type: 'product', product, index});
  });
  return items;
}
