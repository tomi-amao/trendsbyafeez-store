import {PRODUCT_MEDIA_FRAGMENT} from '~/lib/media';
import {Await, redirect, useLoaderData, useSearchParams, useNavigate, Link} from 'react-router';
import type {Route} from './+types/collections.$handle';
import {getPaginationVariables, Analytics, Image, Pagination} from '@shopify/hydrogen';
import {redirectIfHandleIsLocalized} from '~/lib/redirect';
import {ProductItem} from '~/components/ProductItem';
import type {ProductItemFragment} from 'storefrontapi.generated';
import {Suspense, useState, useCallback} from 'react';
import React from 'react';
import {getAdminAccessToken, fetchAdminFiles} from '~/utils/shopify-admin.server';
import {
  readEditorialSettings,
  weaveEditorial,
  type EditorialImage,
  type EditorialSettings,
} from '~/lib/editorial';

function isExcludedByTags(
  product: {tags?: string[] | null},
  excludedTagsUpper: string[],
) {
  if (!excludedTagsUpper.length) return false;
  const tags = product.tags ?? [];
  if (!tags.length) return false;

  const tagSet = new Set(tags.map((tag) => tag.toUpperCase()));
  return excludedTagsUpper.some((excluded) => tagSet.has(excluded));
}

/* ─── Editorial Tile ───────────────────────────────────────────────
   Editorial images are configured per collection with metafields in
   Shopify admin — see app/lib/editorial.ts for the setup. */
function EditorialTile({
  image,
  editorialIndex,
  link,
}: {
  image: EditorialImage;
  editorialIndex: number;
  link: string | null;
}) {
  const side = editorialIndex % 2 === 0 ? 'left' : 'right';
  const className = `editorial-tile editorial-tile--${side}`;
  const img = (
    <Image
      data={{url: image.url, altText: image.alt, id: image.id}}
      className="editorial-tile__img"
      loading="lazy"
      sizes="(min-width: 768px) 25vw, 50vw"
    />
  );
  if (!link) return <div className={className}>{img}</div>;
  if (/^https?:\/\//i.test(link)) {
    return (
      <a href={link} className={className} target="_blank" rel="noopener noreferrer">
        {img}
      </a>
    );
  }
  return (
    <Link to={link} className={className} prefetch="none">
      {img}
    </Link>
  );
}

export const meta: Route.MetaFunction = ({
  data,
}: {
  data?: {collection?: {title?: string | null}};
}) => {
  return [{title: `TRENDSBYAFEEZ | ${data?.collection?.title ?? ''} Collection`}];
};

export async function loader(args: Route.LoaderArgs) {
  const criticalData = await loadCriticalData(args);
  const editorial = readEditorialSettings(criticalData.collection);
  const deferredData = loadDeferredData(args, editorial);
  return {
    ...deferredData,
    ...criticalData,
    editorialInterval: editorial.interval,
    editorialLink: editorial.link,
  };
}

async function loadCriticalData({context, params, request}: Route.LoaderArgs) {
  const {handle} = params;
  const {storefront} = context;
  const env = (context as any).env as Record<string, string | undefined>;
  const paginationVariables = getPaginationVariables(request, {pageBy: 24});

  if (!handle) {
    throw redirect('/collections');
  }

  const url = new URL(request.url);
  const sortKey = url.searchParams.get('sort') || 'COLLECTION_DEFAULT';
  const reverse = url.searchParams.get('reverse') === 'true';
  const availableOnly = url.searchParams.get('available') === 'true';
  const excludedTagsUpper = (env?.EXCLUDED_PRODUCT_TAGS ?? '')
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean)
    .map((tag) => tag.toUpperCase());

  const filters: {available?: boolean}[] = availableOnly ? [{available: true}] : [];

  const [{collection}] = await Promise.all([
    storefront.query(COLLECTION_QUERY, {
      variables: {
        handle,
        sortKey: sortKey as any,
        reverse,
        filters,
        ...paginationVariables,
      },
      cache: storefront.CacheShort(),
    }),
  ]);

  if (!collection) {
    throw new Response(`Collection ${handle} not found`, {status: 404});
  }

  redirectIfHandleIsLocalized(request, {handle, data: collection});

  return {collection, excludedTagsUpper};
}

/**
 * Editorial images: the collection's picked images if set; otherwise every
 * image in Shopify Files whose name starts with its prefix (fetched without
 * blocking the page); otherwise none.
 */
function loadDeferredData({context}: Route.LoaderArgs, editorial: EditorialSettings) {
  if (editorial.pickedImages.length) {
    return {editorialImages: Promise.resolve(editorial.pickedImages)};
  }

  const prefix = editorial.filenamePrefix;
  const env = (context as any).env as Record<string, string | undefined>;
  const clientId = env?.SHOPIFY_CLIENT_ID;
  const clientSecret = env?.SHOPIFY_CLIENT_SECRET;
  const storeDomain = env?.PUBLIC_STORE_DOMAIN;

  const editorialImages: Promise<EditorialImage[]> =
    prefix && clientId && clientSecret && storeDomain
      ? getAdminAccessToken(storeDomain, clientId, clientSecret)
          .then((token) =>
            fetchAdminFiles(storeDomain, token, {filenamePrefix: prefix, limit: 20}),
          )
          .then((files) =>
            files
              .filter((f) => f.image !== null)
              .map((f) => ({id: f.id, url: f.image!.url, alt: f.alt})),
          )
          .catch((error: unknown) => {
            console.error('[editorial] Could not load images for prefix', prefix, error);
            return [];
          })
      : Promise.resolve([]);

  return {editorialImages};
}

const SORT_OPTIONS = [
  {label: 'Featured', value: 'COLLECTION_DEFAULT', reverse: false},
  {label: 'Best Selling', value: 'BEST_SELLING', reverse: false},
  {label: 'A – Z', value: 'TITLE', reverse: false},
  {label: 'Z – A', value: 'TITLE', reverse: true},
  {label: 'Price: Low → High', value: 'PRICE', reverse: false},
  {label: 'Price: High → Low', value: 'PRICE', reverse: true},
  {label: 'Newest', value: 'CREATED', reverse: true},
];

export default function Collection() {
  const {collection, editorialImages, editorialInterval, editorialLink, excludedTagsUpper} =
    useLoaderData<typeof loader>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [sortOpen, setSortOpen] = useState(false);

  const currentSort = searchParams.get('sort') || 'COLLECTION_DEFAULT';
  const currentReverse = searchParams.get('reverse') === 'true';
  const availableFilter = searchParams.get('available') === 'true';

  const handleSort = useCallback(
    (value: string, reverse: boolean) => {
      const params = new URLSearchParams(searchParams);
      params.set('sort', value);
      if (reverse) {
        params.set('reverse', 'true');
      } else {
        params.delete('reverse');
      }
      navigate(`?${params.toString()}`, {preventScrollReset: true});
      setSortOpen(false);
    },
    [navigate, searchParams],
  );

  const handleAvailability = useCallback(
    (available: boolean) => {
      const params = new URLSearchParams(searchParams);
      if (available) {
        params.set('available', 'true');
      } else {
        params.delete('available');
      }
      navigate(`?${params.toString()}`, {preventScrollReset: true});
    },
    [navigate, searchParams],
  );

  const productCount = collection.products.nodes.filter(
    (product: ProductItemFragment) => !isExcludedByTags(product, excludedTagsUpper),
  ).length;
  const currentSortLabel =
    SORT_OPTIONS.find(
      (o) => o.value === currentSort && o.reverse === currentReverse,
    )?.label ?? 'Featured';

  return (
    <div className="">
      {/* Collection Header */}
      {/* <div className="collection-header">
        {collection.image && (
          <>
            <Image
              data={collection.image}
              sizes="100vw"
              className="collection-header__image"
              alt={collection.image.altText || collection.title}
              loading="eager"
            />
            <div className="collection-header__overlay" />
          </>
        )}
        <div className="collection-header__content collection-header__content--bottom-left">
          <h1 className="collection-header__title collection-header__title--sm">{collection.title}</h1>
        </div>
      </div> */}

      {/* ── Sticky Controls Bar ── */}
      <div className="collection-controls">
        <span className="collection-controls__count">
          {productCount} {productCount === 1 ? 'item' : 'items'}
        </span>

        <div className="collection-controls__right">
          {/* Availability filter pills */}
          <div className="collection-filter-group" role="group" aria-label="Filter by availability">
            <button
              className={`collection-filter-pill${
                !availableFilter ? ' collection-filter-pill--active' : ''
              }`}
              onClick={() => handleAvailability(false)}
            >
              All
            </button>
            <button
              className={`collection-filter-pill${
                availableFilter ? ' collection-filter-pill--active' : ''
              }`}
              onClick={() => handleAvailability(true)}
            >
              In Stock
            </button>
          </div>

          {/* Sort dropdown */}
          <div className="collection-controls__sort" style={{position: 'relative'}}>
            <button
              className="collection-controls__sort-btn"
              onClick={() => setSortOpen(!sortOpen)}
              aria-expanded={sortOpen}
              aria-haspopup="listbox"
            >
              <span className="collection-controls__sort-label">Sort:</span>
              {currentSortLabel}
              <svg
                width="10"
                height="6"
                viewBox="0 0 10 6"
                fill="none"
                style={{marginLeft: '5px', transition: 'transform 0.2s', transform: sortOpen ? 'rotate(180deg)' : 'none'}}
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
            {sortOpen && (
              <ul className="collection-controls__sort-dropdown" role="listbox">
                {SORT_OPTIONS.map((opt) => {
                  const isActive =
                    opt.value === currentSort &&
                    opt.reverse === currentReverse;
                  return (
                    <li key={opt.label} role="option" aria-selected={isActive}>
                      <button
                        onClick={() => handleSort(opt.value, opt.reverse)}
                        className={isActive ? 'is-active' : ''}
                      >
                        {isActive && (
                          <svg width="8" height="8" viewBox="0 0 8 8" fill="none" style={{marginRight: '6px'}}>
                            <path d="M1 4L3 6L7 2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                          </svg>
                        )}
                        {opt.label}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* ── Product Grid ── */}
      <div className="collection-products">
        <Pagination connection={collection.products}>
          {({nodes: rawNodes, isLoading, PreviousLink, NextLink}) => {
            const nodes = (rawNodes as ProductItemFragment[]).filter(
              (product) => !isExcludedByTags(product, excludedTagsUpper),
            );

            return (
              <div>
                <div className="pagination-link">
                  <PreviousLink>
                    {isLoading ? 'Loading...' : <span className="pagination-btn">Load Previous</span>}
                  </PreviousLink>
                </div>
                <Suspense
                  fallback={
                    <div className="products-grid">
                      {nodes.map((product, index) => (
                        <ProductItem
                          key={product.id}
                          product={product}
                          loading={index < 8 ? 'eager' : undefined}
                          showCollectionPreorderBadge
                        />
                      ))}
                    </div>
                  }
                >
                  <Await resolve={editorialImages}>
                    {(resolvedImages) => {
                      const hasImages = resolvedImages.length > 0;
                      const items = weaveEditorial(
                        nodes,
                        resolvedImages.length,
                        editorialInterval,
                      );

                      return (
                        <div className={`products-grid${hasImages ? ' products-grid--editorial' : ''}`}>
                          {items.map((item) => {
                            if (item.type === 'editorial') {
                              return (
                                <EditorialTile
                                  key={`editorial-${item.editorialIndex}`}
                                  image={resolvedImages[item.editorialIndex % resolvedImages.length]}
                                  editorialIndex={item.editorialIndex}
                                  link={editorialLink}
                                />
                              );
                            }
                            return (
                              <ProductItem
                                key={item.product.id}
                                product={item.product}
                                loading={item.index < 8 ? 'eager' : undefined}
                                showCollectionPreorderBadge
                              />
                            );
                          })}
                        </div>
                      );
                    }}
                  </Await>
                </Suspense>
                <div className="pagination-link">
                  <NextLink>
                    {isLoading ? 'Loading...' : <span className="pagination-btn">Load More</span>}
                  </NextLink>
                </div>
              </div>
            );
          }}
        </Pagination>
      </div>

      {/* Sparse collection prompt */}
      {productCount <= 2 && (
        <div className="collection-sparse">
          <p className="collection-sparse__text">More styles coming soon.</p>
          <Link to="/collections" className="collection-sparse__link">
            Explore All Collections
          </Link>
        </div>
      )}

      <Analytics.CollectionView
        data={{
          collection: {
            id: collection.id,
            handle: collection.handle,
          },
        }}
      />
    </div>
  );
}

const PRODUCT_ITEM_FRAGMENT = `#graphql
  fragment MoneyProductItem on MoneyV2 {
    amount
    currencyCode
  }
  fragment ProductItem on Product {
    collabPartner: metafield(namespace: "custom", key: "collab_partner") {
      value
    }
    collabColor: metafield(namespace: "custom", key: "collab_color") {
      value
    }
    collabTag: metafield(namespace: "custom", key: "collab_tag") {
      value
    }
    id
    handle
    title
    tags
    options(first: 5) {
      name
      optionValues {
        name
      }
    }
    availableForSale
    totalInventory
    featuredImage {
      id
      altText
      url
      width
      height
    }
    media(first: 2) {
      nodes {
        ...ProductMedia
      }
    }
    priceRange {
      minVariantPrice {
        ...MoneyProductItem
      }
      maxVariantPrice {
        ...MoneyProductItem
      }
    }
  }
` as const;

const COLLECTION_QUERY = `#graphql
  ${PRODUCT_ITEM_FRAGMENT}
  ${PRODUCT_MEDIA_FRAGMENT}
  query Collection(
    $handle: String!
    $country: CountryCode
    $language: LanguageCode
    $first: Int
    $last: Int
    $startCursor: String
    $endCursor: String
    $sortKey: ProductCollectionSortKeys
    $reverse: Boolean
    $filters: [ProductFilter!]
  ) @inContext(country: $country, language: $language) {
    collection(handle: $handle) {
      id
      handle
      title
      description
      # Editorial tiles — see app/lib/editorial.ts
      editorialImages: metafield(namespace: "custom", key: "editorial_images") {
        references(first: 20) {
          nodes {
            __typename
            ... on MediaImage {
              id
              image {
                url
                altText
              }
            }
          }
        }
      }
      editorialPrefix: metafield(namespace: "custom", key: "editorial_prefix") {
        value
      }
      editorialInterval: metafield(namespace: "custom", key: "editorial_interval") {
        value
      }
      editorialLink: metafield(namespace: "custom", key: "editorial_link") {
        value
      }
      image {
        id
        url
        altText
        width
        height
      }
      products(
        first: $first,
        last: $last,
        before: $startCursor,
        after: $endCursor,
        sortKey: $sortKey,
        reverse: $reverse,
        filters: $filters
      ) {
        nodes {
          ...ProductItem
        }
        pageInfo {
          hasPreviousPage
          hasNextPage
          endCursor
          startCursor
        }
      }
    }
  }
` as const;
