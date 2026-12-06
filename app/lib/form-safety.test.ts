import {describe, expect, it} from 'vitest';
import {
  escapeHtml,
  isCrossSiteRequest,
  isHoneypotFilled,
  multiLine,
  singleLine,
} from './form-safety';

function form(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

describe('singleLine', () => {
  it('collapses line breaks and tabs into single spaces', () => {
    expect(singleLine(form({name: ' Ada\r\nBcc:\tx '}), 'name', 100)).toBe('Ada Bcc: x');
  });

  it('limits length and handles missing fields', () => {
    expect(singleLine(form({name: 'abcdef'}), 'name', 3)).toBe('abc');
    expect(singleLine(form({}), 'name', 10)).toBe('');
  });
});

describe('multiLine', () => {
  it('keeps line breaks but trims and limits length', () => {
    expect(multiLine(form({message: '  hi\nthere  '}), 'message', 100)).toBe('hi\nthere');
    expect(multiLine(form({message: 'abcdef'}), 'message', 4)).toBe('abcd');
  });
});

describe('isHoneypotFilled', () => {
  it('is true only when the hidden website field has content', () => {
    expect(isHoneypotFilled(form({website: 'spam.example'}))).toBe(true);
    expect(isHoneypotFilled(form({website: '  '}))).toBe(false);
    expect(isHoneypotFilled(form({}))).toBe(false);
  });
});

describe('escapeHtml', () => {
  it('escapes HTML special characters', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;',
    );
  });
});

describe('isCrossSiteRequest', () => {
  const req = (headers: Record<string, string>) =>
    new Request('https://shop.test/api/enquiry', {method: 'POST', headers});

  it('allows same-site posts and requests without an Origin', () => {
    expect(isCrossSiteRequest(req({Origin: 'https://shop.test'}))).toBe(false);
    expect(isCrossSiteRequest(req({}))).toBe(false);
    expect(isCrossSiteRequest(req({'Sec-Fetch-Site': 'same-origin'}))).toBe(false);
  });

  it('flags other origins, cross-site fetches and malformed origins', () => {
    expect(isCrossSiteRequest(req({Origin: 'https://evil.example'}))).toBe(true);
    expect(isCrossSiteRequest(req({'Sec-Fetch-Site': 'cross-site'}))).toBe(true);
    expect(isCrossSiteRequest(req({Origin: 'null'}))).toBe(true);
  });
});
