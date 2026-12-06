import {data, type LoaderFunctionArgs} from 'react-router';
import {CAP_CLIP_HANDLE} from '~/lib/capClipUpsell';

/** Returns the cap clip's first variant for the cart upsell card. */
export async function loader({context}: LoaderFunctionArgs) {
  const {storefront} = context;
  try {
    const {product} = await storefront.query(CAP_CLIP_QUERY, {
      variables: {handle: CAP_CLIP_HANDLE},
      cache: storefront.CacheShort(),
    });
    const variant = product?.selectedOrFirstAvailableVariant;
    if (!product || !variant?.availableForSale) return data({clip: null});

    return data({
      clip: {
        title: product.title,
        handle: product.handle,
        variantId: variant.id,
        price: variant.price,
        image: variant.image ?? product.featuredImage ?? null,
      },
    });
  } catch (error) {
    console.error('[api.cap-clip]', error);
    return data({clip: null});
  }
}

const CAP_CLIP_QUERY = `#graphql
  query CapClip(
    $handle: String!
    $country: CountryCode
    $language: LanguageCode
  ) @inContext(country: $country, language: $language) {
    product(handle: $handle) {
      title
      handle
      featuredImage {
        id
        url
        altText
        width
        height
      }
      selectedOrFirstAvailableVariant {
        id
        availableForSale
        price {
          amount
          currencyCode
        }
        image {
          id
          url
          altText
          width
          height
        }
      }
    }
  }
` as const;
