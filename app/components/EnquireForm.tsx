import {useEffect, useId, useRef, useState} from 'react';
import {Link, useFetcher} from 'react-router';

type EnquiryResponse = {success: boolean; error?: string};

/**
 * "Enquire" button that expands, in place, into an enquiry form.
 * Used instead of Add to cart on products tagged `enquire`.
 * Submits to /api/enquiry, which emails the shop.
 */
export function EnquireForm({
  productTitle,
  productHandle,
  variantId,
  variantTitle,
  defaultOpen = false,
}: {
  productTitle: string;
  productHandle: string;
  /** Selected variant GID — added to the Shopify draft order created for the enquiry. */
  variantId?: string | null;
  /** Selected variant, e.g. "M / Black". Omitted for single-variant products. */
  variantTitle?: string | null;
  /** Open straight away (e.g. when arriving from quick view's Enquire link). */
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const fetcher = useFetcher<EnquiryResponse>();
  const bodyRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const id = useId();

  const isSending = fetcher.state !== 'idle';
  const sent = fetcher.data?.success === true;
  const error = fetcher.data?.success === false ? fetcher.data.error : undefined;
  const variant =
    variantTitle && variantTitle !== 'Default Title' ? variantTitle : undefined;

  // Keep the collapsed form out of the tab order / accessibility tree.
  useEffect(() => {
    if (bodyRef.current) bodyRef.current.inert = !open;
  }, [open]);

  // When opened, move focus to the first field once the panel has expanded.
  useEffect(() => {
    if (!open || sent) return;
    const timer = setTimeout(() => {
      nameRef.current?.focus({preventScroll: true});
      rootRef.current?.scrollIntoView({behavior: 'smooth', block: 'nearest'});
    }, defaultOpen ? 600 : 320);
    return () => clearTimeout(timer);
  }, [open, sent, defaultOpen]);

  const toggle = () => {
    if (sent) return;
    setOpen((value) => !value);
  };

  const fieldStyle = (index: number) =>
    ({'--enquire-i': index}) as React.CSSProperties;

  return (
    <div
      ref={rootRef}
      className={`enquire${open ? ' enquire--open' : ''}${sent ? ' enquire--sent' : ''}`}
    >
      <button
        type="button"
        className="enquire__toggle"
        aria-expanded={open}
        aria-controls={`${id}-panel`}
        onClick={toggle}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && open && !sent) setOpen(false);
        }}
      >
        <span className="enquire__labels">
          <span className="enquire__label enquire__label--closed">Enquire</span>
          <span className="enquire__label enquire__label--open" aria-hidden={!open}>
            {sent ? 'Enquiry sent' : 'Enquire about this piece'}
          </span>
        </span>
        <span className="enquire__icon" aria-hidden="true" />
      </button>

      <div
        ref={bodyRef}
        id={`${id}-panel`}
        className="enquire__body"
        role="region"
        aria-label={`Enquire about ${productTitle}`}
      >
        <div className="enquire__inner">
          {sent ? (
            <div className="enquire__success" role="status">
              <p className="enquire__success-title">Thank you</p>
              <p className="enquire__success-text">
                We&apos;ve received your enquiry about {productTitle}
                {variant ? ` (${variant})` : ''} and will reply by email within
                1–2 business days.
              </p>
            </div>
          ) : (
            <fetcher.Form method="post" action="/api/enquiry" className="enquire__form">
              {/* The server looks the product up from these; title and variant name come from Shopify */}
              <input type="hidden" name="productHandle" value={productHandle} />
              {variantId && <input type="hidden" name="variantId" value={variantId} />}
              {/* Honeypot — hidden from people, tempting to bots */}
              <div className="enquire__hp" aria-hidden="true">
                <label>
                  Website
                  <input type="text" name="website" tabIndex={-1} autoComplete="off" />
                </label>
              </div>

              {variant && (
                <p className="enquire__field enquire__selection" style={fieldStyle(0)}>
                  Selected: <span>{variant}</span>
                </p>
              )}

              <div className="enquire__row">
                <label className="enquire__field" style={fieldStyle(1)}>
                  <span className="enquire__field-label">Name</span>
                  <input
                    ref={nameRef}
                    className="enquire__input"
                    name="name"
                    type="text"
                    autoComplete="name"
                    required
                    maxLength={120}
                  />
                </label>
                <label className="enquire__field" style={fieldStyle(2)}>
                  <span className="enquire__field-label">Email</span>
                  <input
                    className="enquire__input"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    maxLength={200}
                  />
                </label>
              </div>

              <label className="enquire__field" style={fieldStyle(3)}>
                <span className="enquire__field-label">
                  Phone <span className="enquire__optional">(optional)</span>
                </span>
                <input
                  className="enquire__input"
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  maxLength={40}
                />
              </label>

              <label className="enquire__field" style={fieldStyle(4)}>
                <span className="enquire__field-label">Message</span>
                <textarea
                  className="enquire__input enquire__textarea"
                  name="message"
                  required
                  maxLength={4000}
                  rows={4}
                  placeholder={`I'm interested in ${productTitle}…`}
                />
              </label>

              {error && (
                <p className="enquire__error" role="alert">
                  {error}
                </p>
              )}

              <button
                type="submit"
                className="enquire__submit enquire__field"
                style={fieldStyle(5)}
                disabled={isSending}
              >
                <span>{isSending ? 'Sending' : 'Send enquiry'}</span>
                {isSending ? (
                  <span className="enquire__spinner" aria-hidden="true" />
                ) : (
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                    <path
                      d="M1 7h12M8 2l5 5-5 5"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                )}
              </button>

              <p className="enquire__privacy enquire__field" style={fieldStyle(6)}>
                We&apos;ll only use your details to reply to this enquiry. See our{' '}
                <Link to="/policies/privacy-policy">Privacy Policy</Link>.
              </p>
            </fetcher.Form>
          )}
        </div>
      </div>
    </div>
  );
}
