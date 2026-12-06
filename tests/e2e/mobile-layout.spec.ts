import {
  collectLayoutIssues,
  expectGoodLayout,
  expectNoPageErrors,
  findProductWith,
  firstLinkPath,
  gotoAndSettle,
  listProductPaths,
  test,
} from './support/mobile';

/**
 * Every key page, on every device size in playwright.config.ts, must:
 *  - fit the screen (no sideways scroll / zoom-out)
 *  - have a header whose items don't collide
 *  - use 16px+ form fields (no iOS zoom on focus)
 *  - have tap targets of at least 24x24px
 *  - have no text under 9px
 *  - not start content behind the fixed header
 *  - throw no uncaught JavaScript errors
 */
const STATIC_PAGES: Array<[string, string]> = [
  ['home', '/'],
  ['collections index', '/collections'],
  ['all products', '/collections/all'],
  ['cart', '/cart'],
  ['search results', '/search?q=a'],
  ['contact', '/pages/contact'],
  ['about', '/pages/about'],
  ['cookie policy', '/pages/cookie-policy'],
  ['policies', '/policies'],
  ['blogs', '/blogs'],
  ['404 page', '/this-page-does-not-exist'],
];

for (const [name, path] of STATIC_PAGES) {
  test(`layout: ${name}`, async ({page, pageErrors}, testInfo) => {
    await gotoAndSettle(page, path);
    const width = testInfo.project.use.viewport!.width;
    expectGoodLayout(await collectLayoutIssues(page, width), `${name} (${path}) at ${width}px`);
    expectNoPageErrors(pageErrors);
  });
}

// Pages that depend on the live catalogue are discovered, not hard-coded
const DYNAMIC_PAGES: Array<[string, string]> = [
  ['a product with sizes', '.product-options-item--size'],
  ['an enquire-only product', '.enquire'],
];

test('layout: first product', async ({page, pageErrors}, testInfo) => {
  const [first] = await listProductPaths(page);
  test.skip(!first, 'No products in /collections/all');
  await gotoAndSettle(page, first);
  const width = testInfo.project.use.viewport!.width;
  expectGoodLayout(await collectLayoutIssues(page, width), `${first} at ${width}px`);
  expectNoPageErrors(pageErrors);
});

for (const [name, selector] of DYNAMIC_PAGES) {
  test(`layout: ${name}`, async ({page, pageErrors}, testInfo) => {
    const path = await findProductWith(page, selector);
    test.skip(!path, `No product found for: ${name}`);
    await gotoAndSettle(page, path!);
    const width = testInfo.project.use.viewport!.width;
    expectGoodLayout(await collectLayoutIssues(page, width), `${path} at ${width}px`);
    expectNoPageErrors(pageErrors);
  });
}

test('layout: first collection', async ({page, pageErrors}, testInfo) => {
  await page.goto('/collections', {waitUntil: 'load'});
  const href = await firstLinkPath(page, 'main a[href*="/collections/"]:not([href$="/collections/all"])');
  test.skip(!href, 'No collections listed');
  await gotoAndSettle(page, href!);
  const width = testInfo.project.use.viewport!.width;
  expectGoodLayout(await collectLayoutIssues(page, width), `${href} at ${width}px`);
  expectNoPageErrors(pageErrors);
});

test('layout: first blog and article', async ({page, pageErrors}, testInfo) => {
  await page.goto('/blogs', {waitUntil: 'load'});
  const blogPath = await firstLinkPath(page, 'main a[href*="/blogs/"]');
  test.skip(!blogPath, 'No blogs');
  const width = testInfo.project.use.viewport!.width;

  await gotoAndSettle(page, blogPath!);
  expectGoodLayout(await collectLayoutIssues(page, width), `${blogPath} at ${width}px`);

  const articlePath = await firstLinkPath(page, `main a[href*="${blogPath}/"]`);
  if (articlePath) {
    await gotoAndSettle(page, articlePath);
    expectGoodLayout(await collectLayoutIssues(page, width), `${articlePath} at ${width}px`);
  }
  expectNoPageErrors(pageErrors);
});
