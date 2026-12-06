/**
 * Emails the shop via Resend (https://resend.com) — server-side only.
 * Used by product enquiries and the contact page.
 *
 * Environment variables (set in Oxygen / .env):
 *   RESEND_API_KEY       — required. Resend → API Keys (sending access is enough).
 *   ENQUIRY_FROM_EMAIL   — sender; must be on a domain verified in Resend.
 *                          Default: "TRENDSBYAFEEZ <enquiries@trendsbyafeez.com>"
 *   ENQUIRY_TO_EMAIL     — where messages go. Default: info@trendsbyafeez.com
 */
import {escapeHtml} from '~/lib/form-safety';

export const DEFAULT_SHOP_TO = 'info@trendsbyafeez.com';
export const DEFAULT_SHOP_FROM = 'TRENDSBYAFEEZ <enquiries@trendsbyafeez.com>';

/** [label, value, optional link] rows shown above the message. */
export type EmailDetail = [label: string, value: string, href?: string];

export type ShopEmail = {
  /** Used in logs, e.g. "enquiry" or "contact". */
  source: string;
  subject: string;
  /** Small grey heading at the top of the email, e.g. "New product enquiry". */
  heading: string;
  /** The customer's address — replying to the email goes straight to them. */
  replyTo: string;
  details: EmailDetail[];
  message: string;
};

/** Sends the email; returns false (and logs why) instead of throwing. */
export async function sendShopEmail(
  env: Record<string, string | undefined>,
  email: ShopEmail,
): Promise<boolean> {
  const apiKey = env.RESEND_API_KEY;
  if (!apiKey) {
    console.error(`[${email.source}] RESEND_API_KEY is not set — email skipped`);
    return false;
  }

  const text = [
    ...email.details.map(([label, value, href]) =>
      href && href !== value ? `${label}: ${value} (${href})` : `${label}: ${value}`,
    ),
    '',
    email.message,
  ].join('\n');

  const html = `
    <div style="font-family:Helvetica,Arial,sans-serif;font-size:14px;color:#111;line-height:1.5">
      <p style="margin:0 0 16px;font-size:12px;letter-spacing:1px;text-transform:uppercase;color:#737373">${escapeHtml(email.heading)}</p>
      <table cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin-bottom:16px">
        ${email.details
          .map(
            ([label, value, href]) =>
              `<tr><td style="padding:4px 16px 4px 0;color:#737373">${escapeHtml(label)}</td><td style="padding:4px 0">${
                href ? `<a href="${escapeHtml(href)}">${escapeHtml(value)}</a>` : escapeHtml(value)
              }</td></tr>`,
          )
          .join('')}
      </table>
      <p style="margin:0;white-space:pre-wrap">${escapeHtml(email.message)}</p>
    </div>`;

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: env.ENQUIRY_FROM_EMAIL || DEFAULT_SHOP_FROM,
        to: [env.ENQUIRY_TO_EMAIL || DEFAULT_SHOP_TO],
        reply_to: email.replyTo,
        subject: email.subject,
        text,
        html,
      }),
    });

    if (!response.ok) {
      console.error(
        `[${email.source}] Resend responded ${response.status}:`,
        await response.text().catch(() => ''),
      );
      return false;
    }
    return true;
  } catch (error) {
    console.error(`[${email.source}] Failed to reach Resend`, error);
    return false;
  }
}
