import {useOptimisticCart} from '@shopify/hydrogen';
import {Link} from 'react-router';
import type {CartApiQueryFragment} from 'storefrontapi.generated';
import {useAside} from '~/components/Aside';
import {CartLineItem, type CartLine} from '~/components/CartLineItem';
import {CartSummary} from './CartSummary';
import {CartOffers} from './CartOffers';
import {getCartShipsFrom} from '~/lib/shipsFrom';

export type CartLayout = 'page' | 'aside';

export type CartMainProps = {
  cart: CartApiQueryFragment | null;
  layout: CartLayout;
};

export type LineItemChildrenMap = {[parentId: string]: CartLine[]};
/** Returns a map of all line items and their children. */
function getLineItemChildrenMap(lines: CartLine[]): LineItemChildrenMap {
  const children: LineItemChildrenMap = {};
  for (const line of lines) {
    if ('parentRelationship' in line && line.parentRelationship?.parent) {
      const parentId = line.parentRelationship.parent.id;
      if (!children[parentId]) children[parentId] = [];
      children[parentId].push(line);
    }
    if ('lineComponents' in line) {
      const children = getLineItemChildrenMap(line.lineComponents);
      for (const [parentId, childIds] of Object.entries(children)) {
        if (!children[parentId]) children[parentId] = [];
        children[parentId].push(...childIds);
      }
    }
  }
  return children;
}

export function CartMain({layout, cart: originalCart}: CartMainProps) {
  const cart = useOptimisticCart(originalCart);

  const linesCount = Boolean(cart?.lines?.nodes?.length || 0);
  const withDiscount =
    cart &&
    Boolean(cart?.discountCodes?.filter((code) => code.applicable)?.length);
  const className = `cart-main ${withDiscount ? 'with-discount' : ''}`;
  const cartHasItems = cart?.totalQuantity ? cart.totalQuantity > 0 : false;
  const childrenMap = getLineItemChildrenMap(cart?.lines?.nodes ?? []);

  return (
    <section
      className={className}
      aria-label={layout === 'page' ? 'Cart page' : 'Cart drawer'}
    >
      <CartEmpty hidden={linesCount} layout={layout} />
      <div className="cart-details">
        <div className="cart-lines-wrapper">
          <p id="cart-lines" className="sr-only">
            Line items
          </p>
          {/* Offers sit above the line items so they're visible without scrolling */}
          {cartHasItems && <CartShipsFromNotice lines={cart?.lines?.nodes ?? []} />}
          {cartHasItems && <CartOffers lines={cart?.lines?.nodes ?? []} />}
          <ul className="cart-lines" aria-labelledby="cart-lines">
            {(cart?.lines?.nodes ?? []).map((line) => {
              if (
                'parentRelationship' in line &&
                line.parentRelationship?.parent
              ) {
                return null;
              }
              return (
                <CartLineItem
                  key={line.id}
                  line={line}
                  layout={layout}
                  childrenMap={childrenMap}
                />
              );
            })}
          </ul>
        </div>
        {cartHasItems && <CartSummary cart={cart} layout={layout} />}
      </div>
    </section>
  );
}

function CartEmpty({
  hidden = false,
  layout,
}: {
  hidden: boolean;
  layout?: CartMainProps['layout'];
}) {
  const {close} = useAside();
  return (
    <div hidden={hidden} className="cart-empty">
      <div className="cart-empty__inner">
        <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" style={{opacity: 0.2, marginBottom: '1.5rem'}}>
          <path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z" />
          <line x1="3" y1="6" x2="21" y2="6" />
          <path d="M16 10a4 4 0 01-8 0" />
        </svg>
        <p className="cart-empty__title">Your cart is empty</p>
        <p className="cart-empty__subtitle">
          Looks like you haven&rsquo;t added anything yet.
        </p>
        <Link
          to="/collections"
          onClick={close}
          prefetch="viewport"
          className="cart-empty__cta"
        >
          Continue Shopping
        </Link>
      </div>
    </div>
  );
}

/** Tells the customer the whole order waits for an item with a ships-from date. */
function CartShipsFromNotice({lines}: {lines: CartLine[]}) {
  const shipsFrom = getCartShipsFrom(lines);
  if (!shipsFrom) return null;
  return (
    <div className="cart-ships-from" role="note">
      <p className="cart-ships-from__title">Dispatched from {shipsFrom.label}</p>
      <p className="cart-ships-from__detail">
        Your order includes {shipsFrom.titles.join(' and ')}, so everything is sent
        together from {shipsFrom.label}.
      </p>
    </div>
  );
}
