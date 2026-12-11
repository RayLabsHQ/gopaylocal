import { describe, expect, it } from 'vitest';
import { couponPrefixProblem, MAX_ALLOWED_DOMAINS, normalizeAllowedDomain, parseAllowedDomains } from './campaign-fields';
import { createCampaignSchema } from './index';

describe('normalizeAllowedDomain', () => {
  it.each([
    ['example.com', 'example.com'],
    ['  Example.COM ', 'example.com'],
    ['https://example.com/pricing?x=1', 'example.com'],
    ['http://shop.example.com:8080', 'shop.example.com'],
    ['example.com/pricing', 'example.com'],
    ['*.example.com', 'example.com'],
    ['example.com.', 'example.com'],
    ['localhost', 'localhost'],
    ['localhost:3000', 'localhost'],
    ['bücher.de', 'xn--bcher-kva.de'],
  ])('%s -> %s', (raw, host) => {
    expect(normalizeAllowedDomain(raw)).toBe(host);
  });

  it.each(['', '   ', 'not a domain', 'exa_mple.com', 'https://', '*.'])('refuses %j', (raw) => {
    expect(normalizeAllowedDomain(raw)).toBeNull();
  });

  it('gives what the banner compares: the hostname of the page origin', () => {
    // banner-script.ts domainAllowed: originHost === d || originHost.endsWith(`.${d}`)
    const stored = normalizeAllowedDomain('https://Example.com/')!;
    expect(new URL('https://www.example.com').hostname.endsWith(`.${stored}`)).toBe(true);
    expect(new URL('https://example.com').hostname).toBe(stored);
  });
});

describe('parseAllowedDomains', () => {
  it('splits on lines, commas and spaces, and drops repeats', () => {
    expect(parseAllowedDomains('example.com\nhttps://example.com/, shop.example.com  app.example.com\n\n')).toEqual({
      domains: ['example.com', 'shop.example.com', 'app.example.com'],
      invalid: [],
      problem: null,
    });
  });

  it('is empty for an empty list (every site allowed)', () => {
    expect(parseAllowedDomains('  \n ')).toEqual({ domains: [], invalid: [], problem: null });
  });

  it('names the entries that are not domains', () => {
    const r = parseAllowedDomains('example.com\nfoo_bar');
    expect(r.invalid).toEqual(['foo_bar']);
    expect(r.problem).toBe('This isn’t a domain: foo_bar');
  });

  it('refuses more domains than the API stores', () => {
    const text = Array.from({ length: MAX_ALLOWED_DOMAINS + 1 }, (_, i) => `d${i}.example.com`).join('\n');
    expect(parseAllowedDomains(text).problem).toBe(`At most ${MAX_ALLOWED_DOMAINS} domains.`);
  });

  it('produces a list the campaign schema accepts', () => {
    const { domains } = parseAllowedDomains('https://example.com\nwww.example.org');
    expect(createCampaignSchema.safeParse({ productId: 'p', name: 'n', allowedDomains: domains }).success).toBe(true);
  });
});

describe('couponPrefixProblem', () => {
  it.each(['', 'PPP', 'SAVE20', 'abcdEFGH'])('accepts %j', (p) => {
    expect(couponPrefixProblem(p)).toBeNull();
    if (p) expect(createCampaignSchema.safeParse({ productId: 'p', name: 'n', couponPrefix: p }).success).toBe(true);
  });

  it.each([
    ['SAVE-20', 'Use letters and digits only.'],
    ['ABCDEFGHI', 'At most 8 characters.'],
  ])('refuses %j like the schema', (p, message) => {
    expect(couponPrefixProblem(p)).toBe(message);
    expect(createCampaignSchema.safeParse({ productId: 'p', name: 'n', couponPrefix: p }).success).toBe(false);
  });
});
