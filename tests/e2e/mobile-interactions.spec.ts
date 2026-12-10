import type {Locator, Page} from '@playwright/test';
import {expect, expectNoPageErrors, findProductWith, gotoAndSettle, test} from './support/mobile';

/**
 * Touch interactions on small and common phones (phone-320, phone-390).
 * Uses real taps. Forms are opened but never submitted, so these tests send
 * no emails and create no draft orders.
 */

/** The element must be fully on screen horizontally. */
async function expectWithinScreen(page: Page, locator: Locator, what: string) {
  const box = await locator.boundingBox();
  const width = page.viewportSize()!.width;
  expect(box, `${what} should be visible`).not.toBeNull();
  expect(box!.x, `${what} starts off the left edge`).toBeGreaterThanOrEqual(-1);
  expect(box!.x + box!.width, `${what} runs off the right edge`).toBeLessThanOrEqual(width + 1);
}

const openDrawer = (page: Page) => page.locator('.overlay.expanded aside');

test('MENU opens the menu panel, with SHOP expandable inside', async ({page, pageErrors}) => {
  await gotoAndSettle(page, '/');
  await page.locator('.header__left').getByRole('button', {name: /menu/i}).tap();
  const drawer = openDrawer(page);
  await expect(drawer).toBeVisible();
  await expectWithinScreen(page, drawer, 'Menu panel');

  const shopToggle = drawer.locator('.mobile-menu-item__toggle').first();
  if (await shopToggle.count()) {
    await shopToggle.tap();
    await expect(drawer.locator('.mobile-submenu')).toBeVisible();
  }
  expectNoPageErrors(pageErrors);
});

test('SHOP opens the collections dropdown on tap instead of navigating', async ({page, pageErrors}) => {
  await gotoAndSettle(page, '/');
  const shop = page.locator('.header__shop > .header__text-btn');
  test.skip(!(await shop.count()), 'No SHOP dropdown (no collections)');

  await shop.tap();
  await expect(page.locator('.header__shop')).toHaveClass(/header__shop--open/);
  await expect(page).toHaveURL(/\/$/);
  const menu = page.locator('.header__shop-menu');
  await expectWithinScreen(page, menu, 'SHOP dropdown');

  // Tapping a collection navigates and closes the dropdown
  const link = page.locator('.header__shop-link').nth(1);
  const href = await link.getAttribute('href');
  await link.tap();
  await expect(page).toHaveURL(new RegExp(`${href}$`));
  await expect(page.locator('.header__shop--open')).toHaveCount(0);
  expectNoPageErrors(pageErrors);
});

test('SEARCH opens the search drawer with a 16px+ input', async ({page, pageErrors}) => {
  await gotoAndSettle(page, '/');
  await page.locator('.header__right').getByRole('button', {name: /search/i}).tap();
  const drawer = openDrawer(page);
  await expect(drawer).toBeVisible();
  await expectWithinScreen(page, drawer, 'Search drawer');

  const input = drawer.locator('input[type="search"]');
  await expect(input).toBeVisible();
  const fontSize = await input.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(fontSize, 'Search input under 16px makes iOS zoom in').toBeGreaterThanOrEqual(16);
  await input.fill('a');
  await expect(drawer).toBeVisible();
  expectNoPageErrors(pageErrors);
});

test('CART opens the cart drawer', async ({page, pageErrors}) => {
  await gotoAndSettle(page, '/');
  await page.locator('.header__right').getByRole('button', {name: /cart/i}).tap();
  const drawer = openDrawer(page);
  await expect(drawer).toBeVisible();
  await expectWithinScreen(page, drawer, 'Cart drawer');
  expectNoPageErrors(pageErrors);
});

test('the + on a product card opens quick view on screen', async ({page, pageErrors}) => {
  await gotoAndSettle(page, '/collections/all');
  // Sold-out and coming-soon cards hide their + on purpose, so use the first visible one
  const plus = page.locator('.product-card__mobile-add:visible').first();
  test.skip(!(await plus.count()), 'No product cards with a quick-view button');
  await plus.scrollIntoViewIfNeeded();
  await plus.tap();
  const panel = page.locator('.quickview-panel');
  await expect(panel).toBeVisible();
  await expectWithinScreen(page, panel, 'Quick view');
  expectNoPageErrors(pageErrors);
});

test('size chart fits the screen with every size visible', async ({page, pageErrors}) => {
  const path = await findProductWith(page, '.product-options__size-chart');
  test.skip(!path, 'No product with a size chart');
  await gotoAndSettle(page, path!);
  await page.locator('.product-options__size-chart').tap();
  const modal = page.locator('.size-chart-modal');
  await expect(modal).toBeVisible();
  await expectWithinScreen(page, modal, 'Size chart');
  const fits = await page
    .locator('.size-chart-table-wrap')
    .evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
  expect(fits, 'Size chart table needs sideways scrolling').toBe(true);
  expectNoPageErrors(pageErrors);
});

test('choosing a size and adding to cart shows it in the cart drawer', async ({page, pageErrors}) => {
  const path = await findProductWith(page, '.product-options-item--size:not(.product-options-item--unavailable)');
  test.skip(!path, 'No in-stock product with sizes');
  await gotoAndSettle(page, path!);
  await page.locator('.product-options-item--size:not(.product-options-item--unavailable)').first().tap();
  const add = page.locator('.add-to-cart-button');
  test.skip(await add.isDisabled(), 'Selected size is not purchasable');
  await add.tap();
  const drawer = openDrawer(page);
  await expect(drawer).toBeVisible();
  await expect(drawer.locator('li').first()).toBeVisible();
  await expectWithinScreen(page, drawer, 'Cart drawer');
  expectNoPageErrors(pageErrors);
});

test('Enquire opens the enquiry form with 16px+ fields (not submitted)', async ({page, pageErrors}) => {
  const path = await findProductWith(page, '.enquire');
  test.skip(!path, 'No enquire-only product');
  await gotoAndSettle(page, path!);
  await page.locator('.enquire__toggle').tap();
  const form = page.locator('.enquire--open .enquire__form');
  await expect(form).toBeVisible();
  await expectWithinScreen(page, page.locator('.enquire'), 'Enquiry form');

  const smallFields = await form.locator('input:not([type=hidden]):not([name=website]), textarea').evaluateAll((fields) =>
    fields
      .filter((f) => parseFloat(getComputedStyle(f).fontSize) < 16)
      .map((f) => (f as HTMLInputElement).name),
  );
  expect(smallFields, 'Fields under 16px make iOS zoom in').toEqual([]);
  expectNoPageErrors(pageErrors);
});

test('quick view of an enquire-only product offers Enquire, not Add to cart', async ({page, pageErrors}) => {
  await gotoAndSettle(page, '/collections/all');
  const enquireCard = await findEnquireCardPlus(page);
  test.skip(!enquireCard, 'No enquire-only product card');
  await enquireCard!.scrollIntoViewIfNeeded();
  await enquireCard!.tap();
  const panel = page.locator('.quickview-panel');
  await expect(panel).toBeVisible();
  await expect(panel.locator('.quickview-panel__enquire')).toBeVisible();
  await expect(panel.locator('button.quickview-panel__add-to-cart')).toHaveCount(0);
  expectNoPageErrors(pageErrors);
});

/** The "+" button of the first card whose product is enquire-only. */
async function findEnquireCardPlus(page: Page): Promise<Locator | null> {
  const enquirePath = await findProductWith(page, '.enquire');
  if (!enquirePath) return null;
  await gotoAndSettle(page, '/collections/all');
  const handle = enquirePath.split('/products/')[1];
  const card = page.locator('.product-card-wrapper', {has: page.locator(`a[href*="/products/${handle}"]`)}).first();
  return (await card.count()) ? card.locator('.product-card__mobile-add') : null;
}
