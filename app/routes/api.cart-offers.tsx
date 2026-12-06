import {data, type LoaderFunctionArgs} from 'react-router';
import type {MoneyV2} from '@shopify/hydrogen/storefront-api-types';
import {CAP_CLIP_HANDLE} from '~/lib/completeTheSet';
import {CCH_CAP_HANDLE, CCH_PANT_HANDLE} from '~/lib/cchPair';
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
    image: product.featuredImage ?? null,
    variants,
  };
}

/** Products the cart offers can suggest (cap clip, durag, CCH pair). */
export async function loader({context}: LoaderFunctionArgs) {
  const {storefront} = context;
  try {
    const result = await storefront.query(CART_OFFERS_QUERY, {
      variables: {
        clip: CAP_CLIP_HANDLE,
        cchCap: CCH_CAP_HANDLE,
        cchPant: CCH_PANT_HANDLE,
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
      cchCap: toOffer(result.cchCap),
      cchPant: toOffer(result.cchPant),
    });
  } catch (error) {
    console.error('[api.cart-offers]', error);
    return data({clip: null, durag: null, cchCap: null, cchPant: null});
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
  query CartOffers(
    $clip: String!
    $cchCap: String!
    $cchPant: String!
    $duragQuery: String!
    $country: CountryCode
    $language: LanguageCode
  ) @inContext(country: $country, language: $language) {
    clip: product(handle: $clip) {
      ...CartOfferProduct
    }
    cchCap: product(handle: $cchCap) {
      ...CartOfferProduct
    }
    cchPant: product(handle: $cchPant) {
      ...CartOfferProduct
    }
    durags: products(first: 5, query: $duragQuery) {
      nodes {
        ...CartOfferProduct
      }
    }
  }
` as const;
