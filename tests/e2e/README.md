# Mobile end-to-end tests

Playwright tests that check the storefront works on phones and tablets.
They emulate real touch devices (touch input, `hover: none`, iPhone user agent).

## What they check

**`mobile-layout.spec.ts`** runs on every key page at 320, 360, 390, 430px,
a landscape phone and a tablet. It checks that:

- the page fits the screen, with no sideways scroll or zoom-out
- the header's MENU / SHOP · logo · SEARCH / CART don't collide
- form fields are at least 16px, so iOS doesn't zoom in on focus
- tap targets are at least 24×24px (inline text links are exempt)
- no text is smaller than 9px (the cart-count superscript is exempt)
- content doesn't start behind the fixed header
- the page throws no uncaught JavaScript errors

**`mobile-interactions.spec.ts`** uses real taps at 320 and 390px. It opens:

- the MENU panel
- the SHOP dropdown (it should open on tap rather than navigate)
- the search drawer
- the cart drawer
- quick view
- the size chart
- add to cart
- the Enquire form, which is opened but **never submitted**, so no emails or
  draft orders are created

Products are found from the live catalogue (the first product with sizes, the
first `enquire` product, and so on) rather than hard-coded. A test is skipped,
not failed, if no matching product exists.

## Running locally

```bash
npm run dev            # in one terminal (http://localhost:3000)
npm run test:e2e       # in another
npm run test:e2e:report  # open the HTML report after a run
```

- It uses your installed Google Chrome, so no browser download is needed.
- Locally the tests run one at a time. The dev server fails requests that
  arrive at the same instant ("The script will never generate a response").
  That's a limitation of the local runtime only. Oxygen handles it fine.
- To run one size or one test:

  ```bash
  npx playwright test --project=phone-320 -g "layout: home"
  ```

- To test another server:

  ```bash
  E2E_BASE_URL=http://localhost:3001 npm run test:e2e
  ```

## In CI

`.github/workflows/oxygen-deployment-1000112801.yml` deploys to Oxygen with
`--auth-bypass-token`, then runs this suite against the new deployment. It
reads the URL and token from `h2_deploy_log.json` and sends the token as the
`oxygen-auth-bypass-token` header. A failing test fails the workflow.

The HTML report is uploaded as the `playwright-report` artifact. Traces are
off in CI because they would record the bypass token. Failure screenshots are
included.
