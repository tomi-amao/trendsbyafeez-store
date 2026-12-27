import {
  PRODUCT_MEDIA_FRAGMENT,
  getProductMedia,
  getStill,
} from '~/lib/media';
import {data, type LoaderFunctionArgs} from 'react-router';
import type {MoneyV2} from '@shopify/hydrogen/storefront-api-types';
import {CAP_CLIP_HANDLE, CAP_TAG} from '~/lib/completeTheSet';
import {PAIR_PANT_HANDLE} from '~/lib/pantPair';
import {DURAG_TAG} from '~/lib/duragBundle';

export type OfferVariant = {
  id: string;
  title: string;
  availableForSale: boolean;
  price: Pick<MoneyV2, 'amount' | 'currencyCode'>;
  selectedOptions: Array<{name: string; value: string}>;
};

export type OfferProduct = {
  id: string;
  title: string;
  handle: string;
  tags: string[];
  /** Ships-from date (YYYY-MM-DD) from the custom.ships_from metafield, if set. */
  shipsFrom: string | null;
  image: {
    id?: string | null;
    url: string;
    altText?: string | null;
    width?: number | null;
    height?: number | null;
  } | null;
  variants: OfferVariant[];
};

type RawProduct = {
  id: string;
  title: string;
  handle: string;
  tags: string[];
  shipsFrom?: {value?: string | null} | null;
  featuredImage?: OfferProduct['image'];
  media?: {nodes: unknown[]} | null;
  variants: {nodes: OfferVariant[]};
} | null;

function toOffer(product: RawProduct | undefined): OfferProduct | null {
  if (!product) return null;
  const variants = product.variants.nodes;
  if (!variants.some((v) => v.availableForSale)) return null;
  return {
    id: product.id,
    title: product.title,
    handle: product.handle,
    tags: product.tags,
    shipsFrom: product.shipsFrom?.value ?? null,
    image: product.featuredImage ?? getStill(getProductMedia(product)[0]),
    variants,
  };
}

/** Products the cart offers can suggest (cap clip, durag, cargo pant, in-stock caps). */
/** At most this many caps are offered next to a lone pant. */
const MAX_PAIR_CAPS = 4;

export async function loader({context}: LoaderFunctionArgs) {
  const {storefront} = context;
  try {
    const result = await storefront.query(CART_OFFERS_QUERY, {
      variables: {
        clip: CAP_CLIP_HANDLE,
        pant: PAIR_PANT_HANDLE,
        capQuery: `tag:${CAP_TAG}`,
        duragQuery: `tag:${DURAG_TAG}`,
      },
      cache: storefront.CacheShort(),
    });
    const durag =
      result.durags.nodes.map(toOffer).find((p: OfferProduct | null) => p) ??
      null;
    return data({
      clip: toOffer(result.clip),
      durag,
      pant: toOffer(result.pant),
      caps: result.caps.nodes
        .map(toOffer)
        .filter((p: OfferProduct | null): p is OfferProduct => p !== null)
        .slice(0, MAX_PAIR_CAPS),
    });
  } catch (error) {
    console.error('[api.cart-offers]', error);
    return data({
      clip: null,
      durag: null,
      pant: null,
      caps: [] as OfferProduct[],
    });
  }
}

const CART_OFFERS_QUERY = `#graphql
  fragment CartOfferProduct on Product {
    id
    title
    handle
    tags
    shipsFrom: metafield(namespace: "custom", key: "ships_from") {
      value
    }
    media(first: 1) {
      nodes {
        ...ProductMedia
      }
    }
    featuredImage {
      id
      url
      altText
      width
      height
    }
    variants(first: 20) {
      nodes {
        id
        title
        availableForSale
        price {
          amount
          currencyCode
        }
        selectedOptions {
          name
          value
        }
      }
    }
  }
  ${PRODUCT_MEDIA_FRAGMENT}
  query CartOffers(
    $clip: String!
    $pant: String!
    $capQuery: String!
    $duragQuery: String!
    $country: CountryCode
    $language: LanguageCode
  ) @inContext(country: $country, language: $language) {
    clip: product(handle: $clip) {
      ...CartOfferProduct
    }
    pant: product(handle: $pant) {
      ...CartOfferProduct
    }
    caps: products(first: 10, query: $capQuery, sortKey: BEST_SELLING) {
      nodes {
        ...CartOfferProduct
      }
    }
    durags: products(first: 5, query: $duragQuery) {
      nodes {
        ...CartOfferProduct
      }
    }
  }
` as const;
