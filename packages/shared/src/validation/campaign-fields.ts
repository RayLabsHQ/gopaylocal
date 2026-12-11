// A campaign's coupon prefix and allowed domains, as a person types them.
// The API schema (campaignFields in ./index) holds the stored form; these turn
// what someone writes in a form into that form, or say what is wrong with it.

/** At most this many allowed domains per campaign (stored in the banner's KV document). */
export const MAX_ALLOWED_DOMAINS = 100;
/** The DNS maximum for a host name. */
export const MAX_DOMAIN_LENGTH = 253;
/** Letters and digits only, at most 8, so generated codes fit every provider's rules. */
export const MAX_COUPON_PREFIX_LENGTH = 8;
export const COUPON_PREFIX_PATTERN = /^[A-Za-z0-9]+$/;

/** What is wrong with a coupon prefix, or null. An empty prefix means the default (PPP). */
export function couponPrefixProblem(prefix: string): string | null {
  const p = prefix.trim();
  if (p === '') return null;
  if (!COUPON_PREFIX_PATTERN.test(p)) return 'Use letters and digits only.';
  if (p.length > MAX_COUPON_PREFIX_LENGTH) return `At most ${MAX_COUPON_PREFIX_LENGTH} characters.`;
  return null;
}

const HOST = /^[a-z0-9-]+(\.[a-z0-9-]+)*$/;

/**
 * The host name the banner compares a page's Origin with, from what a person
 * typed: `https://Example.com/pricing` and `*.example.com` are `example.com`.
 * Null when it isn't a host name. The banner allows a domain and its subdomains.
 */
export function normalizeAllowedDomain(raw: string): string | null {
  let entry = raw.trim().toLowerCase();
  if (entry.startsWith('*.')) entry = entry.slice(2);
  if (entry === '') return null;
  let host: string;
  try {
    // URL gives the host name as an Origin header has it (lower case, punycode).
    host = new URL(entry.includes('://') ? entry : `http://${entry}`).hostname;
  } catch {
    return null;
  }
  host = host.replace(/\.$/, '');
  if (!HOST.test(host) || host.length > MAX_DOMAIN_LENGTH) return null;
  return host;
}

/**
 * A list typed one per line (commas and spaces also separate). `domains` is
 * what to store, without repeats; `invalid` lists the entries that aren't host
 * names; `problem` says why the list can't be saved, or is null.
 */
export function parseAllowedDomains(text: string): { domains: string[]; invalid: string[]; problem: string | null } {
  const domains: string[] = [];
  const invalid: string[] = [];
  for (const entry of text.split(/[\s,]+/)) {
    if (entry === '') continue;
    const host = normalizeAllowedDomain(entry);
    if (host === null) invalid.push(entry);
    else if (!domains.includes(host)) domains.push(host);
  }
  const problem =
    invalid.length > 0
      ? `${invalid.length === 1 ? 'This isn’t a domain' : 'These aren’t domains'}: ${invalid.join(', ')}`
      : domains.length > MAX_ALLOWED_DOMAINS
        ? `At most ${MAX_ALLOWED_DOMAINS} domains.`
        : null;
  return { domains, invalid, problem };
}
