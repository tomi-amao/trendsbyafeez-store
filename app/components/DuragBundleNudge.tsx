import {Money} from '@shopify/hydrogen';
import {AddToCartButton} from '~/components/AddToCartButton';
import type {CartLine} from '~/components/CartLineItem';
import {
  DURAG_BUNDLE_MIN_QTY,
  DURAG_BUNDLE_UNIT_PRICE,
  getDuragBundleProgress,
} from '~/lib/duragBundle';

/**
 * Cart nudge for the durag bundle: with 1–2 durags it offers to add the rest;
 * once Shopify has applied the bundle discount it confirms the saving.
 */
export function DuragBundleNudge({lines}: {lines: CartLine[]}) {
  const {count, remaining, unlocked, discountApplied, variantId, paidPerUnit} =
    getDuragBundleProgress(lines);
  if (count === 0) return null;

  // Re-add the variant already in the cart, with its details for the optimistic cart
  const selectedVariant = lines.find(
    (line) => line.merchandise.id === variantId,
  )?.merchandise;
  const currencyCode =
    lines[0]?.cost?.totalAmount?.currencyCode ?? ('GBP' as const);
  const unitPrice = {amount: DURAG_BUNDLE_UNIT_PRICE, currencyCode};

  if (unlocked) {
    // While an add/update is in flight the line totals are stale, so the per-durag
    // price would be wrong — wait for Shopify's response before confirming it
    const updating = lines.some((line) => line.isOptimistic);
    if (!discountApplied || updating) return null;
    return (
      <div className="cart-offer cart-offer--applied" role="status">
        <p className="cart-offer__title">
          Durag bundle applied:{' '}
          <Money data={{amount: paidPerUnit.toFixed(2), currencyCode}} as="span" />{' '}
          each
        </p>
      </div>
    );
  }

  return (
    <div className="cart-offer" role="group" aria-label="Durag bundle offer">
      <div className="cart-offer__body">
        <p className="cart-offer__eyebrow">
          Buy {DURAG_BUNDLE_MIN_QTY}+ durags
        </p>
        <p className="cart-offer__title">
          Add {remaining} more and pay <Money data={unitPrice} as="span" /> each
        </p>
      </div>
      {variantId && (
        <AddToCartButton
          className="cart-offer__add"
          lines={[{merchandiseId: variantId, quantity: remaining, selectedVariant}]}
        >
          Add {remaining}
        </AddToCartButton>
      )}
    </div>
  );
}
