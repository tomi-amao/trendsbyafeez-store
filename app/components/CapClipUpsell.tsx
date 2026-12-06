import {useEffect} from 'react';
import {useFetcher} from 'react-router';
import {Image, Money} from '@shopify/hydrogen';
import {AddToCartButton} from '~/components/AddToCartButton';
import {CAP_CLIP_OFFER_PRICE, getCapClipOffer} from '~/lib/capClipUpsell';
import type {loader as capClipLoader} from '~/routes/api.cap-clip';
import type {CartLine} from '~/components/CartLineItem';

/**
 * Suggests the cap clip at the offer price while the cart has more caps than clips.
 * The discount itself is applied by Shopify (automatic Buy X Get Y discount).
 */
export function CapClipUpsell({lines}: {lines: CartLine[]}) {
  const {eligible} = getCapClipOffer(lines);
  const fetcher = useFetcher<typeof capClipLoader>();

  useEffect(() => {
    if (eligible && fetcher.state === 'idle' && !fetcher.data) {
      // Fire-and-forget: the fetcher tracks its own loading state and data
      void fetcher.load('/api/cap-clip');
    }
  }, [eligible, fetcher]);

  const clip = fetcher.data?.clip;
  if (!eligible || !clip) return null;

  const offerPrice = {
    amount: CAP_CLIP_OFFER_PRICE,
    currencyCode: clip.price.currencyCode,
  };
  const showStrike = Number(clip.price.amount) > Number(CAP_CLIP_OFFER_PRICE);

  return (
    <div className="cap-clip-upsell" role="group" aria-label="Add a cap clip">
      {clip.image && (
        <div className="cap-clip-upsell__image">
          <Image
            data={clip.image}
            alt={clip.image.altText || clip.title}
            aspectRatio="1/1"
            width={64}
            height={64}
            loading="lazy"
          />
        </div>
      )}
      <div className="cap-clip-upsell__body">
        <p className="cap-clip-upsell__eyebrow">Complete the look</p>
        <p className="cap-clip-upsell__title">{clip.title}</p>
        <p className="cap-clip-upsell__price">
          <Money data={offerPrice} as="span" />
          {showStrike && (
            <s className="cap-clip-upsell__was">
              <Money data={clip.price} as="span" />
            </s>
          )}
          <span className="cap-clip-upsell__note">with your cap</span>
        </p>
      </div>
      <AddToCartButton
        className="cap-clip-upsell__add"
        lines={[{merchandiseId: clip.variantId, quantity: 1}]}
      >
        Add
      </AddToCartButton>
    </div>
  );
}
