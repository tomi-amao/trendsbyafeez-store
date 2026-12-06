import {useEffect} from 'react';
import {useFetcher} from 'react-router';
import {Image, Money} from '@shopify/hydrogen';
import type {CurrencyCode} from '@shopify/hydrogen/storefront-api-types';
import {AddToCartButton} from '~/components/AddToCartButton';
import {DuragBundleNudge} from '~/components/DuragBundleNudge';
import type {CartLine} from '~/components/CartLineItem';
import {getCompleteTheSetOffer, type SetCounts} from '~/lib/completeTheSet';
import {CCH_PAIR_SAVING} from '~/lib/cchPair';
import {planCartOffers} from '~/lib/cartOfferPlan';
import {shipsFromAttributes} from '~/lib/shipsFrom';
import type {
  loader as cartOffersLoader,
  OfferProduct,
  OfferVariant,
} from '~/routes/api.cart-offers';

/**
 * All cart nudges, shown above the line items. A CCH cap can only get one cap deal
 * in Shopify, so the pair and the set offers never both count the same cap.
 *  - CCH pair: cap or pant on its own → suggest the other half (£10 off the pair)
 *  - Complete the set: a cap → suggest the clip and durag at their with-cap prices
 *  - Durag bundle: 1–2 durags → suggest topping up to 3
 * Prices are applied by Shopify's automatic discounts; these cards only advertise them.
 */
export function CartOffers({lines}: {lines: CartLine[]}) {
  // Only offer combinations Shopify will actually honour (see cartOfferPlan.ts)
  const {setCounts: counts, cchSuggest} = planCartOffers(lines);
  const needsProducts = counts.caps > 0 || cchSuggest !== null;
  const fetcher = useFetcher<typeof cartOffersLoader>();

  useEffect(() => {
    if (needsProducts && fetcher.state === 'idle' && !fetcher.data) {
      // Fire-and-forget: the fetcher tracks its own loading state and data
      void fetcher.load('/api/cart-offers');
    }
  }, [needsProducts, fetcher]);

  const products = fetcher.data;

  return (
    <div className="cart-offers">
      {products && cchSuggest === 'pant' && products.cchPant && (
        <CchPairCard product={products.cchPant} />
      )}
      {products && cchSuggest === 'cap' && products.cchCap && (
        <CchPairCard product={products.cchCap} />
      )}
      {products && counts.caps > 0 && (
        <CompleteTheSetCard
          counts={counts}
          clip={products.clip}
          durag={products.durag}
        />
      )}
      <DuragBundleNudge lines={lines} />
    </div>
  );
}

const firstAvailable = (product: OfferProduct) =>
  product.variants.find((v) => v.availableForSale) ?? null;

/** Line input with the variant details Hydrogen needs to show the item instantly. */
function addLine(product: OfferProduct, variant: OfferVariant) {
  const attributes = shipsFromAttributes(product.shipsFrom);
  return {
    merchandiseId: variant.id,
    quantity: 1,
    ...(attributes.length ? {attributes} : {}),
    selectedVariant: {
      ...variant,
      image: product.image,
      product: {
        id: product.id,
        handle: product.handle,
        title: product.title,
        tags: product.tags,
      },
    },
  };
}

function money(amount: number, currencyCode: CurrencyCode) {
  return {amount: amount.toFixed(2), currencyCode};
}

function CompleteTheSetCard({
  counts,
  clip,
  durag,
}: {
  counts: SetCounts;
  clip: OfferProduct | null;
  durag: OfferProduct | null;
}) {
  const clipVariant = clip ? firstAvailable(clip) : null;
  const duragVariant = durag ? firstAvailable(durag) : null;
  const offer = getCompleteTheSetOffer(counts, {
    clip: Number(clipVariant?.price.amount ?? Infinity),
    durag: Number(duragVariant?.price.amount ?? Infinity),
  });

  const rows: Array<{product: OfferProduct; variant: OfferVariant; addPrice: number}> =
    [];
  if (clip && clipVariant && offer.clip.show)
    rows.push({product: clip, variant: clipVariant, addPrice: offer.clip.addPrice});
  if (durag && duragVariant && offer.durag.show)
    rows.push({product: durag, variant: duragVariant, addPrice: offer.durag.addPrice});
  if (rows.length === 0) return null;

  return (
    <div className="cart-offer cart-offer--stacked" role="group" aria-label="Complete the set">
      <p className="cart-offer__eyebrow">Complete the set · prices with your cap</p>
      {rows.map(({product, variant, addPrice}) => (
        <div className="cart-offer__row" key={variant.id}>
          <OfferThumb product={product} />
          <div className="cart-offer__body">
            <p className="cart-offer__name">{product.title}</p>
            <p className="cart-offer__price">
              <span>
                +<Money data={money(addPrice, variant.price.currencyCode)} as="span" />
              </span>
              <s className="cart-offer__was">
                <Money data={variant.price} as="span" />
              </s>
            </p>
          </div>
          <AddToCartButton
            className="cart-offer__add"
            lines={[addLine(product, variant)]}
          >
            Add
          </AddToCartButton>
        </div>
      ))}
    </div>
  );
}

function CchPairCard({product}: {product: OfferProduct}) {
  const variant = firstAvailable(product);
  if (!variant) return null;
  const currencyCode = variant.price.currencyCode;
  const hasSizes = product.variants.length > 1;

  return (
    <div className="cart-offer cart-offer--stacked" role="group" aria-label="CCH pair offer">
      <p className="cart-offer__eyebrow">
        Wear it as a pair · save <Money data={money(CCH_PAIR_SAVING, currencyCode)} as="span" />
      </p>
      <div className="cart-offer__row">
        <OfferThumb product={product} />
        <div className="cart-offer__body">
          <p className="cart-offer__name">{product.title}</p>
          <p className="cart-offer__price">
            <span>
              +
              <Money
                data={money(Number(variant.price.amount) - CCH_PAIR_SAVING, currencyCode)}
                as="span"
              />
            </span>
            <s className="cart-offer__was">
              <Money data={variant.price} as="span" />
            </s>
          </p>
        </div>
        {!hasSizes && (
          <AddToCartButton
            className="cart-offer__add"
            lines={[addLine(product, variant)]}
          >
            Add
          </AddToCartButton>
        )}
      </div>
      {hasSizes && (
        <div className="cart-offer__sizes" role="group" aria-label="Choose a size to add">
          {product.variants.map((v) => (
            <AddToCartButton
              key={v.id}
              className="cart-offer__size"
              disabled={v.availableForSale ? undefined : true}
              lines={[addLine(product, v)]}
            >
              {v.title}
            </AddToCartButton>
          ))}
        </div>
      )}
    </div>
  );
}

function OfferThumb({product}: {product: OfferProduct}) {
  // Keep rows aligned when a product has no image yet
  if (!product.image) return <div className="cart-offer__thumb" aria-hidden="true" />;
  return (
    <div className="cart-offer__thumb">
      <Image
        data={product.image}
        alt={product.image.altText || product.title}
        aspectRatio="1/1"
        width={56}
        height={56}
        loading="lazy"
      />
    </div>
  );
}
