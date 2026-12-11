import { couponPrefixProblem, MAX_COUPON_PREFIX_LENGTH, parseAllowedDomains } from '@gopaylocal/shared'
import { ErrorText } from '~/components/ui/status'

/** What a campaign form sends for these two fields; `problem` blocks saving. */
export function codeAndDomainValues(prefix: string, domainsText: string) {
  const domains = parseAllowedDomains(domainsText)
  const prefixProblem = couponPrefixProblem(prefix)
  return {
    couponPrefix: prefix.trim() === '' ? null : prefix.trim(),
    allowedDomains: domains.domains.length > 0 ? domains.domains : null,
    problem: prefixProblem ?? domains.problem,
  }
}

/** A stored list as the textarea shows it. */
export const domainsToText = (domains: string[] | null | undefined) => (domains ?? []).join('\n')

/**
 * The coupon prefix and the allowed domains of a campaign. The prefix is left
 * out for a campaign Dodo charges country prices for: it has no codes.
 */
export function CodeAndDomainFields({
  prefix,
  onPrefixChange,
  domainsText,
  onDomainsTextChange,
  showPrefix,
  editingExisting = false,
  idPrefix,
}: {
  prefix: string
  onPrefixChange: (prefix: string) => void
  domainsText: string
  onDomainsTextChange: (text: string) => void
  showPrefix: boolean
  /** An existing campaign: its codes already made keep their prefix. */
  editingExisting?: boolean
  idPrefix: string
}) {
  const prefixProblem = couponPrefixProblem(prefix)
  const parsed = parseAllowedDomains(domainsText)
  // Show what will be stored when it differs from what was typed (a pasted URL, capitals).
  const typed = domainsText.split(/[\s,]+/).filter(Boolean)
  const rewritten = parsed.problem === null && parsed.domains.join('\n') !== typed.join('\n')
  const example = `${(prefix.trim() || 'PPP').toUpperCase()}-IN40-K7QX`

  return (
    <>
      {showPrefix && (
        <div>
          <label htmlFor={`${idPrefix}-coupon-prefix`} className="block text-sm font-medium text-text-primary">
            Coupon Prefix
          </label>
          <input
            id={`${idPrefix}-coupon-prefix`}
            type="text"
            value={prefix}
            maxLength={MAX_COUPON_PREFIX_LENGTH + 4}
            onChange={(e) => onPrefixChange(e.target.value)}
            placeholder="PPP"
            spellCheck={false}
            autoComplete="off"
            aria-invalid={prefixProblem ? true : undefined}
            aria-describedby={`${idPrefix}-coupon-prefix-help`}
            className="mt-1 block w-full border border-control px-3 py-2 font-mono text-sm uppercase text-text-primary placeholder:normal-case placeholder:text-text-muted focus:border-brand focus:outline-none"
          />
          {prefixProblem ? (
            <ErrorText id={`${idPrefix}-coupon-prefix-help`} className="mt-1.5">
              {prefixProblem}
            </ErrorText>
          ) : (
            <p id={`${idPrefix}-coupon-prefix-help`} className="mt-1.5 text-[13px] text-text-secondary">
              Codes start with it, like <code className="font-mono text-text-primary">{example}</code>. Letters and digits, at most{' '}
              {MAX_COUPON_PREFIX_LENGTH}; empty means PPP.{editingExisting && ' Codes already created keep the prefix they have.'}
            </p>
          )}
        </div>
      )}

      <div>
        <label htmlFor={`${idPrefix}-allowed-domains`} className="block text-sm font-medium text-text-primary">
          Allowed Domains
        </label>
        <textarea
          id={`${idPrefix}-allowed-domains`}
          rows={3}
          value={domainsText}
          onChange={(e) => onDomainsTextChange(e.target.value)}
          placeholder={'example.com\nshop.example.com'}
          spellCheck={false}
          autoComplete="off"
          aria-invalid={parsed.problem ? true : undefined}
          aria-describedby={`${idPrefix}-allowed-domains-help`}
          className="mt-1 block w-full resize-y border border-control bg-bg px-3 py-2 font-mono text-sm text-text-primary placeholder:text-text-muted focus:border-brand focus:outline-none"
        />
        {parsed.problem ? (
          <ErrorText id={`${idPrefix}-allowed-domains-help`} className="mt-1.5">
            {parsed.problem}
          </ErrorText>
        ) : (
          <div id={`${idPrefix}-allowed-domains-help`} className="mt-1.5 space-y-1 text-[13px] text-text-secondary">
            <p>
              One per line. The banner shows only on these sites and their subdomains; empty means every site. Add{' '}
              <code className="font-mono text-text-primary">localhost</code> to try it on your own computer.
            </p>
            {rewritten && <p>Saved as: {parsed.domains.join(', ')}</p>}
          </div>
        )}
      </div>
    </>
  )
}
