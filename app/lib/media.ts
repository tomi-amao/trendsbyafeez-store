/**
 * Product media: images, hosted video, YouTube/Vimeo and 3D models.
 *
 * Shopify's `images` and `featuredImage` fields leave out everything that isn't
 * an image, so a product whose only media is a video looks empty through them.
 * Query `media` with this fragment instead.
 */
export const PRODUCT_MEDIA_FRAGMENT = `#graphql
  fragment ProductMedia on Media {
    __typename
    id
    alt
    previewImage {
      url
      width
      height
    }
    ... on MediaImage {
      image {
        id
        url
        altText
        width
        height
      }
    }
    ... on Video {
      sources {
        url
        mimeType
        height
      }
    }
    ... on ExternalVideo {
      embedUrl
    }
  }
` as const;

export interface MediaStill {
  id?: string | null;
  url: string;
  altText?: string | null;
  width?: number | null;
  height?: number | null;
}

export interface VideoSource {
  url: string;
  mimeType?: string | null;
  height?: number | null;
}

export type ProductMediaItem =
  | {kind: 'image'; id: string; image: MediaStill}
  | {
      kind: 'video';
      id: string;
      alt: string | null;
      poster: MediaStill | null;
      sources: VideoSource[];
    }
  | {
      kind: 'embed';
      id: string;
      alt: string | null;
      poster: MediaStill | null;
      embedUrl: string;
    };

interface MediaNode {
  __typename?: string;
  id?: string | null;
  alt?: string | null;
  previewImage?: MediaStill | null;
  image?: MediaStill | null;
  sources?: VideoSource[] | null;
  embedUrl?: string | null;
}

/** Any product shape that may carry media, images or a featured image. */
export interface MediaSource {
  media?: {nodes: unknown[]} | null;
  images?: {nodes: MediaStill[]} | null;
  featuredImage?: MediaStill | null;
}

function toMediaItem(node: MediaNode, index: number): ProductMediaItem | null {
  const id = node.id ?? `media-${index}`;
  const alt = node.alt || null;
  const poster = node.previewImage
    ? {...node.previewImage, altText: alt}
    : null;

  if (node.__typename === 'Video') {
    // MP4 only: every browser plays it, HLS (.m3u8) is Safari-only without a library
    const sources = (node.sources ?? []).filter(
      (s) => s.mimeType === 'video/mp4',
    );
    if (sources.length) return {kind: 'video', id, alt, poster, sources};
  }
  if (node.__typename === 'ExternalVideo' && node.embedUrl) {
    return {kind: 'embed', id, alt, poster, embedUrl: node.embedUrl};
  }
  // Images, plus a still of anything we can't play (3D models)
  const image = node.image ?? poster;
  return image ? {kind: 'image', id, image} : null;
}

/** Everything to show for a product, in the order set in Shopify admin. */
export function getProductMedia(
  product: MediaSource | null | undefined,
): ProductMediaItem[] {
  const media = (product?.media?.nodes ?? [])
    .map((node, index) => toMediaItem(node as MediaNode, index))
    .filter((item): item is ProductMediaItem => item !== null);
  if (media.length) return media;

  const images = product?.images?.nodes?.length
    ? product.images.nodes
    : product?.featuredImage
      ? [product.featuredImage]
      : [];
  return images.map((image, index) => ({
    kind: 'image' as const,
    id: image.id ?? `image-${index}`,
    image,
  }));
}

/** The still that stands for a media item: the image itself or a video's poster. */
export function getStill(item: ProductMediaItem | undefined): MediaStill | null {
  if (!item) return null;
  return item.kind === 'image' ? item.image : item.poster;
}

/** The smallest source at least `height` tall, else the largest there is. */
export function pickVideoSource(
  sources: VideoSource[],
  height: number,
): VideoSource | undefined {
  const sorted = [...sources].sort((a, b) => (a.height ?? 0) - (b.height ?? 0));
  return sorted.find((s) => (s.height ?? 0) >= height) ?? sorted.at(-1);
}
