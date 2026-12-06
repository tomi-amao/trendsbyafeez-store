import {defineConfig, devices} from '@playwright/test';

/**
 * Mobile end-to-end tests (tests/e2e).
 *
 * Locally:  run `npm run dev` in another terminal, then `npm run test:e2e`.
 * In CI:    the deploy workflow points E2E_BASE_URL at the fresh Oxygen
 *           deployment and passes OXYGEN_AUTH_BYPASS_TOKEN so the private
 *           preview can be reached.
 */
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';
const bypassToken = process.env.OXYGEN_AUTH_BYPASS_TOKEN;
const isCI = !!process.env.CI;

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

/** A touch phone/tablet of a given size, rendered with Chromium. */
function touchDevice(width: number, height: number) {
  return {
    viewport: {width, height},
    screen: {width, height},
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    userAgent: IPHONE_UA,
    browserName: 'chromium' as const,
  };
}

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  // The local dev server (MiniOxygen + Vite) fails requests that arrive at the
  // same instant ("The script will never generate a response"), so run serially
  // locally. Oxygen deployments handle concurrency fine, so CI runs in parallel.
  workers: isCI ? 4 : 1,
  timeout: 60_000,
  expect: {timeout: 10_000},
  reporter: isCI
    ? [['list'], ['html', {open: 'never'}], ['github']]
    : [['list'], ['html', {open: 'never'}]],
  use: {
    baseURL,
    // Locally use the installed Chrome (no browser download); CI installs Chromium
    channel: isCI ? undefined : 'chrome',
    // Phones use overlay scrollbars that take no space. Linux Chromium (CI)
    // otherwise reserves ~8px for a classic scrollbar, making every
    // full-width element 8px too wide at 320px — a test artifact, not a bug.
    launchOptions: {args: ['--hide-scrollbars']},
    extraHTTPHeaders: bypassToken ? {'oxygen-auth-bypass-token': bypassToken} : undefined,
    // No traces in CI: they record request headers, which would put the Oxygen
    // bypass token into the uploaded report. Failure screenshots are kept.
    trace: isCI ? 'off' : 'retain-on-failure',
    screenshot: 'only-on-failure',
    reducedMotion: 'reduce',
  },
  projects: [
    // Layout checks run on every size; interaction tests on one small and one common phone
    {name: 'phone-320', use: touchDevice(320, 568)},
    {name: 'phone-360', use: touchDevice(360, 740), testIgnore: /interactions/},
    {name: 'phone-390', use: touchDevice(390, 844)},
    {name: 'phone-430', use: touchDevice(430, 932), testIgnore: /interactions/},
    {name: 'phone-landscape', use: touchDevice(844, 390), testIgnore: /interactions/},
    {
      name: 'tablet',
      use: {...devices['iPad Mini'], browserName: 'chromium'},
      testIgnore: /interactions/,
    },
  ],
});
