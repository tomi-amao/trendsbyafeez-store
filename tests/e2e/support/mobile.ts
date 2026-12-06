import {test as base, expect, type Page} from '@playwright/test';

/**
 * Shared fixtures for the mobile e2e suite.
 *
 * - Emulates a touch screen properly: `(hover: none)` + `(pointer: coarse)`,
 *   so touch-only behaviour (e.g. tap-to-open SHOP dropdown) is exercised.
 * - Turns off smooth scrolling and animations so measurements are stable.
 * - Records uncaught page errors; `expectNoPageErrors` fails on them.
 */
export const test = base.extend<{pageErrors: string[]}>({
  pageErrors: async ({page}, provide) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message.split('\n')[0]));
    await provide(errors);
  },
  page: async ({page, browserName}, provide) => {
    if (browserName === 'chromium') {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setEmulatedMedia', {
        features: [
          {name: 'hover', value: 'none'},
          {name: 'pointer', value: 'coarse'},
        ],
      });
    }
    await page.addInitScript(() => {
      const style = document.createElement('style');
      style.textContent = `
        html { scroll-behavior: auto !important; }
        *, *::before, *::after { animation-duration: 0s !important; animation-delay: 0s !important;
          transition-duration: 0s !important; transition-delay: 0s !important; }`;
      document.addEventListener('DOMContentLoaded', () => document.head.appendChild(style));
    });
    await provide(page);
  },
});

export {expect};

/** Navigate, dismiss the cookie banner, and scroll through so lazy/reveal content renders. */
export async function gotoAndSettle(page: Page, path: string) {
  const response = await page.goto(path, {waitUntil: 'load'});
  // Wait for scripts to finish loading so React has hydrated and buttons work
  // (tapping too early, on a cold server, can hit a button with no handler yet)
  await page.waitForLoadState('networkidle', {timeout: 10_000}).catch(() => {});
  await page.waitForTimeout(500);
  const reject = page.getByRole('button', {name: /reject|decline/i}).first();
  if (await reject.isVisible().catch(() => false)) await reject.click().catch(() => {});
  await page.evaluate(async () => {
    const step = window.innerHeight * 0.8;
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 60));
    }
    window.scrollTo(0, 0);
    await new Promise((r) => setTimeout(r, 300));
  });
  return response;
}

export function expectNoPageErrors(errors: string[]) {
  expect(errors, `Uncaught JavaScript errors:\n${errors.join('\n')}`).toEqual([]);
}

export type LayoutIssues = {
  pageWiderThanScreen: string[];
  headerOverlap: string[];
  iosZoomFields: string[];
  smallTapTargets: string[];
  tinyText: string[];
  contentUnderHeader: string[];
};

/**
 * Measures the current page against the mobile layout rules. Each list is
 * empty when the page passes. `deviceWidth` is the emulated screen width
 * (on phones the browser widens its layout to fit overflowing content, so
 * comparing against window.innerWidth would hide the problem).
 */
export async function collectLayoutIssues(page: Page, deviceWidth: number): Promise<LayoutIssues> {
  return page.evaluate((W) => {
    const describe = (el: Element) => {
      const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 2).join('.') : '';
      const text = (el.textContent || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 30);
      return `${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}${text ? ` "${text}"` : ''}`;
    };
    const hidden = (el: Element) => {
      for (let p: Element | null = el; p && p !== document.documentElement; p = p.parentElement) {
        const cs = getComputedStyle(p);
        if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return true;
        if (p.classList.contains('overlay') && !p.classList.contains('expanded')) return true;
      }
      return false;
    };
    const uniq = (items: string[]) => [...new Set(items)].slice(0, 10);
    const issues = {
      pageWiderThanScreen: [] as string[],
      headerOverlap: [] as string[],
      iosZoomFields: [] as string[],
      smallTapTargets: [] as string[],
      tinyText: [] as string[],
      contentUnderHeader: [] as string[],
    };

    // 1. Page must not be wider than the device
    const scrollWidth = document.documentElement.scrollWidth;
    if (scrollWidth > W + 1) {
      const scrollbar = window.innerWidth - document.documentElement.clientWidth;
      issues.pageWiderThanScreen.push(
        `page is ${scrollWidth}px wide on a ${W}px screen (innerWidth ${window.innerWidth}, scrollbar ${scrollbar}px)`,
      );
      // Name the culprits: deepest visible elements past the right edge that
      // aren't inside a scrolling/clipping container or a closed drawer
      const clipped = (el: Element) => {
        for (let q = el.parentElement; q && q !== document.body; q = q.parentElement) {
          if (getComputedStyle(q).overflowX !== 'visible') return true;
        }
        return false;
      };
      const culprits = [...document.querySelectorAll('body *')].filter((el) => {
        if (el.closest('.overlay:not(.expanded)') || hidden(el) || clipped(el)) return false;
        const r = el.getBoundingClientRect();
        if (!r.width || r.right <= W + 1) return false;
        return ![...el.children].some((c) => c.getBoundingClientRect().right > W + 1);
      });
      for (const el of culprits.slice(0, 5)) {
        const r = el.getBoundingClientRect();
        issues.pageWiderThanScreen.push(`  caused by ${describe(el)} (right edge ${Math.round(r.right)}px, ${Math.round(r.width)}px wide)`);
      }
      // Elimination: hide elements one at a time (breadth-first) and report the
      // deepest ones whose removal makes the page fit. Finds invisible or
      // off-screen causes that measuring positions can miss.
      const fits = () => document.documentElement.scrollWidth <= W + 1;
      const fixes: Element[] = [];
      let level: Element[] = [...document.body.children];
      for (let depth = 0; depth < 8 && level.length; depth++) {
        const next: Element[] = [];
        for (const el of level.slice(0, 300)) {
          const node = el as HTMLElement;
          const previous = node.style.display;
          node.style.display = 'none';
          const fixed = fits();
          node.style.display = previous;
          if (fixed) {
            fixes.push(el);
            next.push(...el.children);
          }
        }
        level = next;
      }
      const deepest = fixes.filter((el) => !fixes.some((other) => other !== el && el.contains(other)));
      for (const el of deepest.slice(0, 5)) {
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        issues.pageWiderThanScreen.push(
          `  hiding ${describe(el)} makes it fit (position ${cs.position}, left ${Math.round(r.left)}px, width ${Math.round(r.width)}px, min-width ${cs.minWidth}, white-space ${cs.whiteSpace})`,
        );
      }
    }

    // 2. Header groups must not collide
    const rect = (sel: string) => document.querySelector(sel)?.getBoundingClientRect();
    const L = rect('.header__left');
    const C = rect('.header__center');
    const R = rect('.header__right');
    if (L && C && R) {
      if (L.right > C.left - 2) issues.headerOverlap.push(`left nav overlaps logo by ${Math.round(L.right - C.left)}px`);
      if (C.right > R.left - 2) issues.headerOverlap.push(`logo overlaps right nav by ${Math.round(C.right - R.left)}px`);
      if (R.right > W + 1) issues.headerOverlap.push(`right nav runs off screen (${Math.round(R.right)}px)`);
    }

    // 3. iOS Safari zooms the page when a field under 16px is focused
    for (const el of document.querySelectorAll('input, textarea, select')) {
      const type = (el as HTMLInputElement).type;
      if (['hidden', 'checkbox', 'radio', 'submit', 'button'].includes(type)) continue;
      if ((el as HTMLInputElement).name === 'website') continue; // honeypot
      const size = parseFloat(getComputedStyle(el).fontSize);
      if (size < 16) issues.iosZoomFields.push(`${describe(el)} [name=${(el as HTMLInputElement).name || '?'}] is ${size}px`);
    }

    // 4. Tap targets at least 24x24 (WCAG 2.5.8); inline links inside sentences are exempt
    for (const el of document.querySelectorAll('a[href], button, input:not([type=hidden]), select, textarea, [role=button]')) {
      if (hidden(el) || (el as HTMLInputElement).name === 'website') continue;
      // Measure the element or its largest child (e.g. a logo <a> around an <img>)
      let best = el.getBoundingClientRect();
      for (const child of el.querySelectorAll('*')) {
        const r = child.getBoundingClientRect();
        if (r.width * r.height > best.width * best.height) best = r;
      }
      if (!best.width || !best.height || (best.width >= 24 && best.height >= 24)) continue;
      if (el.tagName === 'A') {
        const own = (el.textContent || '').trim().length;
        const parent = (el.parentElement?.textContent || '').trim().length;
        if (parent > own + 15) continue;
      }
      issues.smallTapTargets.push(`${describe(el)} is ${Math.round(best.width)}x${Math.round(best.height)}px`);
    }

    // 5. No visible text under 9px (the cart count superscript is a deliberate exception)
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const el = node.parentElement;
      if (!el || !node.textContent?.trim() || hidden(el) || el.closest('.header__cart-count')) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const size = parseFloat(getComputedStyle(el).fontSize);
      if (size < 9) issues.tinyText.push(`${describe(el)} is ${size}px`);
    }

    // 6. First text in <main> must not start behind the fixed header (pages without a hero)
    const header = document.querySelector('.header');
    const main = document.querySelector('body > main') || document.querySelector('main');
    if (header && main && !document.querySelector('.hero')) {
      const headerBottom = header.getBoundingClientRect().bottom;
      const w = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) {
        const el = w.currentNode.parentElement;
        if (!el || !w.currentNode.textContent?.trim() || hidden(el)) continue;
        const top = el.getBoundingClientRect().top + window.scrollY;
        if (top < headerBottom - 1) issues.contentUnderHeader.push(`${describe(el)} starts at ${Math.round(top)}px, header ends at ${Math.round(headerBottom)}px`);
        break;
      }
    }

    return {
      pageWiderThanScreen: uniq(issues.pageWiderThanScreen),
      headerOverlap: uniq(issues.headerOverlap),
      iosZoomFields: uniq(issues.iosZoomFields),
      smallTapTargets: uniq(issues.smallTapTargets),
      tinyText: uniq(issues.tinyText),
      contentUnderHeader: uniq(issues.contentUnderHeader),
    };
  }, deviceWidth);
}

/** Fails with a readable list of every rule the page breaks. */
export function expectGoodLayout(issues: LayoutIssues, where: string) {
  const broken = Object.entries(issues).filter(([, list]) => list.length);
  const report = broken.map(([rule, list]) => `  ${rule}:\n${list.map((l) => `    - ${l}`).join('\n')}`).join('\n');
  expect(broken.length, `Mobile layout problems on ${where}:\n${report}`).toBe(0);
}

// ── Finding real pages without hard-coding products ─────────────────

const productCache = new Map<string, string[]>();

/** Product paths listed on /collections/all (cached per worker). */
export async function listProductPaths(page: Page): Promise<string[]> {
  const key = process.env.E2E_BASE_URL || 'local';
  if (productCache.has(key)) return productCache.get(key)!;
  await page.goto('/collections/all', {waitUntil: 'load'});
  const paths = await page.evaluate(() => [
    ...new Set(
      [...document.querySelectorAll<HTMLAnchorElement>('a[href*="/products/"]')]
        .map((a) => new URL(a.href).pathname)
        .filter((p) => /^\/(?:[a-z]{2}-[a-z]{2}\/)?products\/[^/]+$/i.test(p)),
    ),
  ]);
  productCache.set(key, paths);
  return paths;
}

/** First product whose page contains `selector` (e.g. sizes, enquire form), or null. */
export async function findProductWith(page: Page, selector: string, maxToCheck = 15): Promise<string | null> {
  for (const path of (await listProductPaths(page)).slice(0, maxToCheck)) {
    await page.goto(path, {waitUntil: 'domcontentloaded'});
    if ((await page.locator(selector).count()) > 0) return path;
  }
  return null;
}

/** Path of the first link matching `selector`, or null straight away if there is none. */
export async function firstLinkPath(page: Page, selector: string): Promise<string | null> {
  const link = page.locator(selector).first();
  if ((await link.count()) === 0) return null;
  const href = await link.getAttribute('href');
  return href ? new URL(href, 'http://placeholder').pathname : null;
}
