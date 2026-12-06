/**
 * Input handling shared by the site's public forms (product enquiries,
 * contact page). Pure functions — safe to import anywhere.
 */

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Multi-line field (e.g. a message): trimmed and length-limited. */
export function multiLine(formData: FormData, key: string, max: number): string {
  return String(formData.get(key) ?? '').trim().slice(0, max);
}

/** One-line field: line breaks collapsed so they can't distort an email subject or headers. */
export function singleLine(formData: FormData, key: string, max: number): string {
  return String(formData.get(key) ?? '')
    .replace(/[\r\n\t\u2028\u2029]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, max);
}

/** Hidden "website" field: real visitors never fill it in, simple bots do. */
export function isHoneypotFilled(formData: FormData): boolean {
  return String(formData.get('website') ?? '').trim().length > 0;
}

/** True when the browser says this POST came from another website. */
export function isCrossSiteRequest(request: Request): boolean {
  if (request.headers.get('Sec-Fetch-Site') === 'cross-site') return true;
  const origin = request.headers.get('Origin');
  if (!origin) return false;
  try {
    return new URL(origin).host !== new URL(request.url).host;
  } catch {
    return true;
  }
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
