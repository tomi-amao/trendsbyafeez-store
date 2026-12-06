import {Suspense, useEffect, useId, useRef, useState} from 'react';
import {
  Await,
  NavLink,
  useAsyncValue,
  useLocation,
  useRouteLoaderData,
} from 'react-router';
import type {RootLoader} from '~/root';
import {DotLottieReact} from '@lottiefiles/dotlottie-react';
import {
  type CartViewPayload,
  useAnalytics,
  useOptimisticCart,
} from '@shopify/hydrogen';
import type {HeaderQuery, CartApiQueryFragment} from 'storefrontapi.generated';
import {useAside} from '~/components/Aside';
import {getShopNavLinks, getShopUrl, type ShopNavLink} from '~/lib/collections';

interface HeaderProps {
  header: HeaderQuery;
  cart: Promise<CartApiQueryFragment | null>;
  isLoggedIn: Promise<boolean>;
  publicStoreDomain: string;
}

// Timezone config: [label, IANA timezone]
const TIMEZONES = [
  ['Paris', 'Europe/Paris'],
  ['Johannesburg', 'Africa/Johannesburg'],
  ['Dubai', 'Asia/Dubai'],
  ['London', 'Europe/London'],
  ['Tokyo', 'Asia/Tokyo'],
] as const;

function useTimezoneClocks() {
  const [times, setTimes] = useState<string[]>([]);

  useEffect(() => {
    const formatTime = () =>
      TIMEZONES.map(([, tz]) =>
        new Intl.DateTimeFormat('en-GB', {
          timeZone: tz,
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).format(new Date()),
      );
    setTimes(formatTime());
    const id = setInterval(() => setTimes(formatTime()), 30_000);
    return () => clearInterval(id);
  }, []);

  return times;
}

export function Header({
  header,
  isLoggedIn,
  cart,
  publicStoreDomain,
}: HeaderProps) {
  const {shop, menu, collections} = header;
  const [shopMenuOpen, setShopMenuOpen] = useState(false);
  const shopDomains = {
    publicStoreDomain,
    primaryDomainUrl: shop.primaryDomain.url,
  };
  const location = useLocation();
  const rootData = useRouteLoaderData<RootLoader>('root');
  const typefaceUrl = rootData?.typefaceUrl ?? null;
  const isHome =
    location.pathname === '/' ||
    Boolean(location.pathname.match(/^\/[a-z]{2}-[a-z]{2}\/?$/i));
  // Also use transparent header on gallery index (full-screen video hero)
  const isGalleryIndex =
    location.pathname === '/pages/gallery' ||
    Boolean(
      location.pathname.match(/^\/[a-z]{2}-[a-z]{2}\/pages\/gallery\/?$/i),
    );

  // Transparent over the hero at the top of the page; solid white once scrolling
  const [headerState, setHeaderState] = useState<'top' | 'solid'>('top');

  useEffect(() => {
    const handleScroll = () => {
      setHeaderState(window.scrollY > 10 ? 'solid' : 'top');
    };
    window.addEventListener('scroll', handleScroll, {passive: true});
    handleScroll();
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Expose header state for CSS-driven sticky adjustments
  useEffect(() => {
    document.documentElement.dataset.headerState = headerState;
    return () => {
      delete document.documentElement.dataset.headerState;
    };
  }, [headerState]);

  const headerClass = [
    'header',
    (isHome || isGalleryIndex) && headerState === 'top' && !shopMenuOpen
      ? 'header--transparent'
      : 'header--solid',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <header className={headerClass}>
      {/* "I WAS IN …" ticker, directly above the nav bar */}
      <AnnouncementBar />
      <div className="header__bar">
        <div className="header__left">
          <MenuToggle />
          <ShopMenu
            url={getShopUrl(menu, shopDomains)}
            links={getShopNavLinks(menu, collections?.nodes, shopDomains)}
            open={shopMenuOpen}
            onOpenChange={setShopMenuOpen}
          />
        </div>
        <div className="header__center">
          <NavLink prefetch="intent" to="/" end aria-label={shop.name}>
            {typefaceUrl ? (
              <img
                src={typefaceUrl}
                alt={shop.name}
                className="header__typeface"
              />
            ) : (
              <span className="header__logo">{shop.name}</span>
            )}
          </NavLink>
        </div>
        <nav className="header__right" aria-label="Primary">
          <SearchToggle />
          <CartToggle cart={cart} />
        </nav>
      </div>
    </header>
  );
}

/** Scrolling 'I WAS IN ...' ticker - the top strip of the header, above the nav bar. */
function AnnouncementBar() {
  const times = useTimezoneClocks();

  const items = TIMEZONES.map(([label], i) => (
    <span className="announcement-bar__item" key={label}>
      {' '}
      I WAS IN
      <span className="announcement-bar__globe" aria-hidden="true">
        <DotLottieReact
          src="https://lottie.host/27cabdbf-b17b-424c-8b45-8ff884f5bf38/YVx4SYzltC.lottie"
          loop
          autoplay
          style={{width: '13px', height: '13px'}}
        />
      </span>
      <span className="announcement-bar__city">{label}</span>
      <span className="announcement-bar__sep" aria-hidden="true" />
      <span className="announcement-bar__time">{times[i] ?? '--:--'}</span>
    </span>
  ));

  return (
    <div className="announcement-bar">
      <div className="announcement-bar__track">
        {/* Duplicate for seamless loop */}
        {items}
        {items}
        {items}
      </div>
    </div>
  );
}

/** True on devices with a real hover pointer (mouse / trackpad), false on touch screens. */
function canHover() {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches
  );
}

/**
 * SHOP link with a dropdown of collections.
 * - Mouse: hover opens it; clicking SHOP goes straight to the shop page.
 * - Touch: the first tap opens it (tap SHOP again or outside to close);
 *   "All products" and the collections inside navigate.
 * - Keyboard: focusing SHOP opens it; Escape closes it.
 */
function ShopMenu({
  url,
  links,
  open,
  onOpenChange,
}: {
  url: string;
  /** Ordered links under SHOP — from the main menu's "Shop" item (see app/lib/collections.ts). */
  links: ShopNavLink[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const location = useLocation();
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const cancelClose = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
  };
  const show = () => {
    cancelClose();
    onOpenChange(true);
  };
  const hideSoon = () => {
    cancelClose();
    closeTimer.current = setTimeout(() => onOpenChange(false), 150);
  };

  // Close after navigating, and clean up any pending timer
  useEffect(() => {
    onOpenChange(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);
  useEffect(() => cancelClose, []);

  // Touch: a tap anywhere outside closes the open dropdown
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) onOpenChange(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open, onOpenChange]);

  if (!links.length) {
    return (
      <NavLink to={url} prefetch="intent" className="header__text-btn">
        Shop
      </NavLink>
    );
  }

  return (
    <div
      ref={rootRef}
      role="presentation"
      className={`header__shop${open ? ' header__shop--open' : ''}`}
      // Pointer events (not mouse events) so the emulated "mouse enter" a phone
      // fires on tap doesn't open the menu just before the tap's click.
      onPointerEnter={(event) => {
        if (event.pointerType === 'mouse') show();
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === 'mouse') hideSoon();
      }}
      // Only keyboard focus opens it; a tap also focuses the link but must go via onClick.
      onFocus={(event) => {
        if ((event.target as HTMLElement).matches(':focus-visible')) show();
      }}
      onBlur={(event) => {
        if (!rootRef.current?.contains(event.relatedTarget as Node | null))
          hideSoon();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          onOpenChange(false);
          rootRef.current
            ?.querySelector<HTMLElement>('.header__text-btn')
            ?.focus();
        }
      }}
    >
      <NavLink
        to={url}
        prefetch="intent"
        className="header__text-btn"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={(event) => {
          // Touch screens: tap to open/close instead of navigating
          if (!canHover()) {
            event.preventDefault();
            cancelClose();
            onOpenChange(!open);
          }
        }}
      >
        Shop
      </NavLink>
      <div id={menuId} className="header__shop-menu">
        <ul className="header__shop-list">
          <li
            className="header__shop-item header__shop-item--all"
            style={{'--i': 0} as React.CSSProperties}
          >
            <NavLink
              to={url}
              prefetch="intent"
              className="header__shop-link"
              end
              onClick={() => onOpenChange(false)}
            >
              All products
            </NavLink>
          </li>
          {links.map((link, index) => (
            <li
              key={link.id}
              className="header__shop-item"
              style={{'--i': index + 1} as React.CSSProperties}
            >
              <NavLink
                to={link.to}
                prefetch="intent"
                className="header__shop-link"
                onClick={() => onOpenChange(false)}
              >
                {link.title}
              </NavLink>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function MenuToggle() {
  const {open} = useAside();
  return (
    <button className="header__text-btn" onClick={() => open('mobile')}>
      Menu
    </button>
  );
}

function SearchToggle() {
  const {open} = useAside();
  return (
    <button className="header__text-btn" onClick={() => open('search')}>
      Search
    </button>
  );
}

function CartBadge({count}: {count: number}) {
  const {open} = useAside();
  const {publish, shop, cart, prevCart} = useAnalytics();
  return (
    <button
      className="header__text-btn"
      onClick={() => {
        open('cart');
        publish('cart_viewed', {
          cart,
          prevCart,
          shop,
          url: window.location.href || '',
        } as CartViewPayload);
      }}
      aria-label={`Cart (${count} items)`}
    >
      Cart<sup className="header__cart-count">{count}</sup>
    </button>
  );
}

function CartToggle({cart}: Pick<HeaderProps, 'cart'>) {
  return (
    <Suspense fallback={<CartBadge count={0} />}>
      <Await resolve={cart}>
        <CartBanner />
      </Await>
    </Suspense>
  );
}

function CartBanner() {
  const originalCart = useAsyncValue() as CartApiQueryFragment | null;
  const cart = useOptimisticCart(originalCart);
  return <CartBadge count={cart?.totalQuantity ?? 0} />;
}

export function HeaderMenu({
  menu,
  primaryDomainUrl,
  viewport,
  publicStoreDomain,
}: {
  menu: HeaderProps['header']['menu'];
  primaryDomainUrl: string;
  viewport: 'desktop' | 'mobile';
  publicStoreDomain: string;
}) {
  const {close} = useAside();
  const [openSubmenu, setOpenSubmenu] = useState<string | null>(null);

  const resolveUrl = (url: string) =>
    url.includes('myshopify.com') ||
    url.includes(publicStoreDomain) ||
    url.includes(primaryDomainUrl)
      ? new URL(url).pathname
      : url;

  if (viewport === 'mobile') {
    const items = (menu || FALLBACK_HEADER_MENU).items;
    const hasHomeLink = items.some(
      (item) => item.url && resolveUrl(item.url) === '/',
    );

    return (
      <nav className="header-menu-mobile" role="navigation">
        {!hasHomeLink && (
          <NavLink end onClick={close} prefetch="intent" to="/">
            Home
          </NavLink>
        )}
        {items.map((item) => {
          if (!item.url) return null;
          const url = resolveUrl(item.url);
          const hasSubmenu = item.items && item.items.length > 0;
          const isOpen = openSubmenu === item.id;

          if (hasSubmenu) {
            return (
              <div key={item.id} className="mobile-menu-item">
                <button
                  className="mobile-menu-item__toggle"
                  onClick={() => setOpenSubmenu(isOpen ? null : item.id)}
                  aria-expanded={isOpen}
                >
                  {item.title}
                  <svg
                    width="10"
                    height="6"
                    viewBox="0 0 10 6"
                    fill="none"
                    style={{
                      transition: 'transform 0.2s',
                      transform: isOpen ? 'rotate(180deg)' : 'none',
                    }}
                  >
                    <path
                      d="M1 1L5 5L9 1"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
                {isOpen && (
                  <div className="mobile-submenu">
                    <NavLink
                      to={url}
                      prefetch="intent"
                      onClick={close}
                      className="mobile-submenu__link mobile-submenu__link--all"
                    >
                      All {item.title}
                    </NavLink>
                    {item.items!.map((sub) => {
                      if (!sub.url) return null;
                      const subUrl = resolveUrl(sub.url);
                      if (subUrl.includes('/gallery')) return null;
                      return (
                        <NavLink
                          key={sub.id}
                          to={subUrl}
                          prefetch="intent"
                          onClick={close}
                          className="mobile-submenu__link"
                        >
                          {sub.title}
                        </NavLink>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          }

          if (url === '/pages/gallery') {
            return null;
          }

          return (
            <NavLink
              key={item.id}
              end
              onClick={close}
              prefetch="intent"
              to={url}
            >
              {item.title}
            </NavLink>
          );
        })}
        {/* <NavLink end onClick={close} prefetch="intent" to="/account">
          Account
        </NavLink> */}
      </nav>
    );
  }
  return null;
}

const FALLBACK_HEADER_MENU = {
  id: 'gid://shopify/Menu/199655587896',
  items: [
    {
      id: 'gid://shopify/MenuItem/461609500728',
      resourceId: null,
      tags: [],
      title: 'Collections',
      type: 'HTTP',
      url: '/collections',
      items: [],
    },
    {
      id: 'gid://shopify/MenuItem/461609533496',
      resourceId: null,
      tags: [],
      title: 'Blog',
      type: 'HTTP',
      url: '/blogs/journal',
      items: [],
    },
    {
      id: 'gid://shopify/MenuItem/461609566264',
      resourceId: null,
      tags: [],
      title: 'Policies',
      type: 'HTTP',
      url: '/policies',
      items: [],
    },
    {
      id: 'gid://shopify/MenuItem/461609599032',
      resourceId: 'gid://shopify/Page/105312206904',
      tags: [],
      title: 'About',
      type: 'PAGE',
      url: '/pages/about',
      items: [],
    },
  ],
};
