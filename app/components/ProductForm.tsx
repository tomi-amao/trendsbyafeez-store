import {Link, useNavigate, useSearchParams} from 'react-router';
import {type MappedProductOptions} from '@shopify/hydrogen';
import type {
  Maybe,
  ProductOptionValueSwatch,
} from '@shopify/hydrogen/storefront-api-types';
import {Truck} from '@phosphor-icons/react';
import {AddToCartButton} from './AddToCartButton';
import {EnquireForm} from './EnquireForm';
import {useAside} from './Aside';
import {Money} from '@shopify/hydrogen';
import {
  DURAG_BUNDLE_MIN_QTY,
  DURAG_BUNDLE_UNIT_PRICE,
  duragBundleTotal,
} from '~/lib/duragBundle';
import {activeShipsFrom, formatShipsFrom, shipsFromAttributes} from '~/lib/shipsFrom';
import type {ProductFragment} from 'storefrontapi.generated';

type PreorderConfig = {
  isPreorder: boolean;
  sellingPlanId?: string;
  badgeText?: string;
  badgeBackgroundColor?: string;
  badgeTextColor?: string;
  description?: string;
  buttonText?: string;
  estimatedShipText?: string;
  depositPercentage?: number | null;
};

const MS_PER_WEEK = 7 * 24 * 60 * 60 * 1000;

function toEstimatedShipDate(value: string): Date | null {
  const dateParts = value.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/);
  if (!dateParts) return null;

  const [, yearRaw, monthRaw, dayRaw] = dateParts;
  const year = Number.parseInt(yearRaw, 10);
  const month = Number.parseInt(monthRaw, 10);
  const day = Number.parseInt(dayRaw, 10);

  if (
    !Number.isFinite(year) ||
    !Number.isFinite(month) ||
    !Number.isFinite(day) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }

  const parsedDate = new Date(year, month - 1, day);
  return Number.isNaN(parsedDate.getTime()) ? null : parsedDate;
}

function formatEstimatedShipText(value?: string): string | undefined {
  if (!value) return undefined;

  const trimmed = value.trim();
  if (!trimmed) return undefined;

  const estimatedShipDate = toEstimatedShipDate(trimmed);
  if (estimatedShipDate) {
    const now = new Date();
    const weekUpperBound = Math.max(
      1,
      Math.ceil((estimatedShipDate.getTime() - now.getTime()) / MS_PER_WEEK),
    );
    const weekLowerBound = Math.max(0, weekUpperBound - 1);

    return `${weekLowerBound}-${weekUpperBound} weeks`;
  }

  return trimmed;
}

export function ProductForm({
  productOptions,
  selectedVariant,
  onSizeChartClick,
  comingSoon = false,
  preorderConfig,
  enquire,
  duragBundle = false,
  shipsFrom,
}: {
  productOptions: MappedProductOptions[];
  selectedVariant: ProductFragment['selectedOrFirstAvailableVariant'];
  onSizeChartClick?: () => void;
  comingSoon?: boolean;
  preorderConfig?: PreorderConfig;
  /** Set for products tagged `enquire`: shows the Enquire form instead of Add to cart. */
  enquire?: {productTitle: string; productHandle: string};
  /** Set for products tagged `DURAG`: shows the buy-3+ bundle offer. */
  duragBundle?: boolean;
  /** custom.ships_from metafield (YYYY-MM-DD): holds the whole order until that date. */
  shipsFrom?: string | null;
}) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const {open} = useAside();

  // Check if any size option is selected
  const sizeOption = productOptions.find(
    (opt) => opt.name.toLowerCase() === 'size',
  );
  const hasSizeSelected = sizeOption?.optionValues.some((v) => v.selected);
  const isPreorder = preorderConfig?.isPreorder === true;

  const buttonLabel = (() => {
    if (isPreorder) {
      if (hasSizeSelected === false && sizeOption) return 'Select a size';
      return preorderConfig?.buttonText || 'Pre-order';
    }

    if (selectedVariant?.availableForSale) {
      if (hasSizeSelected === false && sizeOption) return 'Select a size';
      return 'Add to cart';
    }

    return comingSoon ? 'Coming soon' : 'Sold out';
  })();

  const buttonDisabled = isPreorder
    ? !selectedVariant || (!!sizeOption && hasSizeSelected === false)
    : !selectedVariant || !selectedVariant.availableForSale;

  const depositText = (() => {
    if (typeof preorderConfig?.depositPercentage !== 'number') return null;

    if (preorderConfig.depositPercentage >= 100) {
      return '';
    }

    return `Pay ${preorderConfig.depositPercentage}% today, remainder on fulfillment`;
  })();
  const estimatedShipText = formatEstimatedShipText(
    preorderConfig?.estimatedShipText,
  );
  const shipsFromDate = activeShipsFrom(shipsFrom);
  const allLineAttributes = [
    ...(isPreorder && estimatedShipText
      ? [{key: 'Estimated ship date', value: estimatedShipText}]
      : []),
    ...shipsFromAttributes(shipsFrom),
  ];
  const lineAttributes = allLineAttributes.length ? allLineAttributes : undefined;

  return (
    <div className="product-form">
      {productOptions.map((option) => {
        if (option.optionValues.length === 1) return null;

        const isSize = option.name.toLowerCase() === 'size';
        const isColor = option.name.toLowerCase() === 'color' || option.name.toLowerCase() === 'colour';

        return (
          <div className="product-options" key={option.name}>
            <div className="product-options__header">
              <h5>{option.name}</h5>
              {isSize && onSizeChartClick && (
                <button
                  type="button"
                  className="product-options__size-chart"
                  onClick={onSizeChartClick}
                >
                  View size chart +
                </button>
              )}
            </div>
            <div className={`product-options-grid ${isColor ? 'product-options-grid--color' : ''} ${isSize ? 'product-options-grid--size' : ''}`}>
              {option.optionValues.map((value) => {
                const {
                  name,
                  handle,
                  variantUriQuery,
                  selected,
                  available,
                  exists,
                  isDifferentProduct,
                  swatch,
                } = value;

                const itemClass = isColor
                  ? 'product-options-item product-options-item--color'
                  : isSize
                  ? 'product-options-item product-options-item--size'
                  : 'product-options-item';

                if (isDifferentProduct) {
                  return (
                    <Link
                      className={`${itemClass}${selected ? ' product-options-item--selected' : ''}${!available ? ' product-options-item--unavailable' : ''}`}
                      key={option.name + name}
                      prefetch="intent"
                      preventScrollReset
                      replace
                      to={`/products/${handle}?${variantUriQuery}`}
                    >
                      <ProductOptionSwatch swatch={swatch} name={name} isColor={isColor} />
                    </Link>
                  );
                } else {
                  return (
                    <button
                      type="button"
                      className={`${itemClass}${selected ? ' product-options-item--selected' : ''}${!available ? ' product-options-item--unavailable' : ''}${exists && !selected ? ' link' : ''}`}
                      key={option.name + name}
                      disabled={!exists}
                      onClick={() => {
                        if (!selected) {
                          void navigate(`?${variantUriQuery}`, {
                            replace: true,
                            preventScrollReset: true,
                          });
                        }
                      }}
                    >
                      <ProductOptionSwatch swatch={swatch} name={name} isColor={isColor} />
                    </button>
                  );
                }
              })}
            </div>
          </div>
        );
      })}

      {enquire ? (
        <EnquireForm
          productTitle={enquire.productTitle}
          productHandle={enquire.productHandle}
          variantId={selectedVariant?.id}
          variantTitle={selectedVariant?.title}
          defaultOpen={searchParams.has('enquire')}
        />
      ) : (
      <>
      {isPreorder && (
        <div className="product-preorder" aria-live="polite">
          {preorderConfig?.badgeText && (
            <span
              className="product-preorder__badge"
              style={{
                background: preorderConfig.badgeBackgroundColor || '#f4ead2',
                color: preorderConfig.badgeTextColor || '#111',
              }}
            >
              {preorderConfig.badgeText}
            </span>
          )}

          {preorderConfig?.description && (
            <p className="product-preorder__description">{preorderConfig.description}</p>
          )}

          {estimatedShipText && (
            <p className="product-preorder__eta">
              <Truck
                aria-hidden="true"
                className="product-preorder__eta-icon"
                size={14}
                weight="regular"
              />
              <span>Estimated ship date: {estimatedShipText}</span>
            </p>
          )}

          {depositText && <p className="product-preorder__deposit">{depositText}</p>}
        </div>
      )}

      {shipsFromDate && <ShipsFromNotice date={shipsFromDate} />}

      <AddToCartButton
        className={isPreorder ? 'add-to-cart-button--preorder' : undefined}
        disabled={buttonDisabled}
        onClick={() => {
          open('cart');
        }}
        lines={
          selectedVariant
            ? [
                {
                  merchandiseId: selectedVariant.id,
                  quantity: 1,
                  ...(lineAttributes ? {attributes: lineAttributes} : {}),
                  ...(isPreorder && preorderConfig?.sellingPlanId
                    ? {sellingPlanId: preorderConfig.sellingPlanId}
                    : {}),
                  selectedVariant,
                },
              ]
            : []
        }
      >
        {buttonLabel}
      </AddToCartButton>

      {duragBundle && !isPreorder && selectedVariant?.availableForSale && (
        <div className="durag-bundle">
          <p className="durag-bundle__note">
            Buy {DURAG_BUNDLE_MIN_QTY} or more:{' '}
            <Money
              data={{
                amount: DURAG_BUNDLE_UNIT_PRICE,
                currencyCode: selectedVariant.price.currencyCode,
              }}
              as="span"
            />{' '}
            each
          </p>
          <AddToCartButton
            className="durag-bundle__add"
            onClick={() => {
              open('cart');
            }}
            lines={[
              {
                merchandiseId: selectedVariant.id,
                quantity: DURAG_BUNDLE_MIN_QTY,
                ...(lineAttributes ? {attributes: lineAttributes} : {}),
                selectedVariant,
              },
            ]}
          >
            Add {DURAG_BUNDLE_MIN_QTY} for{' '}
            <Money
              data={{
                amount: duragBundleTotal(),
                currencyCode: selectedVariant.price.currencyCode,
              }}
              as="span"
            />
          </AddToCartButton>
        </div>
      )}
      </>
      )}
    </div>
  );
}

function ProductOptionSwatch({
  swatch,
  name,
  isColor,
}: {
  swatch?: Maybe<ProductOptionValueSwatch> | undefined;
  name: string;
  isColor?: boolean;
}) {
  const image = swatch?.image?.previewImage?.url;
  const color = swatch?.color;

  if (isColor && (image || color)) {
    return (
      <div
        aria-label={name}
        className="product-option-swatch"
        style={{
          backgroundColor: color || 'transparent',
        }}
      >
        {!!image && <img src={image} alt={name} />}
      </div>
    );
  }

  if (!image && !color) return name;

  return (
    <div
      aria-label={name}
      className="product-option-swatch"
      style={{
        backgroundColor: color || 'transparent',
      }}
    >
      {!!image && <img src={image} alt={name} />}
    </div>
  );
}

/** Dispatch notice for products held back to a ships-from date. */
export function ShipsFromNotice({date}: {date: string}) {
  const label = formatShipsFrom(date);
  return (
    <div className="ships-from" role="note">
      <p className="ships-from__title">
        <Truck aria-hidden="true" className="ships-from__icon" size={14} weight="regular" />
        <span>Ships from {label}</span>
      </p>
      <p className="ships-from__detail">
        Orders including this item are dispatched together from {label}.
      </p>
    </div>
  );
}
