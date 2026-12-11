import { basePriceProblem, CURRENCY_SYMBOLS } from '@gopaylocal/shared'
import { minorUnitExponent, SUPPORTED_CURRENCY_CODES } from '@gopaylocal/shared/currency'
import { ApiError } from '~/lib/api'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select'
import { ErrorText } from '~/components/ui/status'

export type ProductDraft = { name: string; url: string; currency: string; basePrice: string }

/** The basePrice message from a 400 { details: { fieldErrors: { basePrice } } }, if any. */
export function serverPriceError(err: Error | null): string | null {
  if (!(err instanceof ApiError) || err.status !== 400) return null
  const fieldErrors = (err.data?.details as { fieldErrors?: Record<string, string[]> } | undefined)?.fieldErrors
  return fieldErrors?.basePrice?.[0] ?? null
}

/** The price problem the API would report (createProductSchema), or null. */
export function draftPriceProblem(draft: ProductDraft): string | null {
  return draft.basePrice === '' ? null : basePriceProblem(Number(draft.basePrice), draft.currency)
}

const inputClass = 'mt-1 block w-full border border-control px-3 py-2 text-sm text-text-primary focus:border-brand focus:outline-none'

/**
 * A product's name, URL, currency and full price, shared by the Add product
 * page and the Edit product panel so both check the price the same way.
 * `serverError` is the last save's error; a price error in it is shown under
 * the price until the price or currency changes (`onFieldChange` clears it).
 */
export function ProductFields({
  draft,
  onChange,
  serverError,
  onFieldChange,
  idPrefix = 'product',
}: {
  draft: ProductDraft
  onChange: (draft: ProductDraft) => void
  serverError: Error | null
  onFieldChange?: () => void
  idPrefix?: string
}) {
  const id = (field: string) => `${idPrefix}-${field}`
  // A price is a whole number of the currency's minor units, at least one.
  const exponent = minorUnitExponent(draft.currency)
  const minorUnit = (1 / 10 ** exponent).toFixed(exponent)
  const priceError = draftPriceProblem(draft) ?? serverPriceError(serverError)
  const set = (patch: Partial<ProductDraft>, clearsServerPriceError = false) => {
    onChange({ ...draft, ...patch })
    if (clearsServerPriceError && serverPriceError(serverError)) onFieldChange?.()
  }

  return (
    <>
      <div>
        <label htmlFor={id('name')} className="block text-sm font-medium text-text-primary">
          Product Name
        </label>
        <input
          id={id('name')}
          type="text"
          required
          value={draft.name}
          onChange={(e) => set({ name: e.target.value })}
          placeholder="e.g. Pro Plan"
          className={inputClass}
        />
      </div>

      <div>
        <label htmlFor={id('url')} className="block text-sm font-medium text-text-primary">
          Product URL
        </label>
        <input
          id={id('url')}
          type="url"
          required
          value={draft.url}
          onChange={(e) => set({ url: e.target.value })}
          placeholder="https://example.com/pricing"
          className={inputClass}
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-text-primary">Currency</label>
        <Select value={draft.currency} onValueChange={(currency) => set({ currency }, true)}>
          <SelectTrigger className="mt-1 w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {/* The currencies the API accepts (USD and every country's currency). */}
              {SUPPORTED_CURRENCY_CODES.map((c) => (
                <SelectItem key={c} value={c}>
                  {CURRENCY_SYMBOLS[c] ? `${c} (${CURRENCY_SYMBOLS[c]})` : c}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>

      <div>
        <label htmlFor={id('basePrice')} className="block text-sm font-medium text-text-primary">
          Base Price
        </label>
        <div className="relative mt-1">
          <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-text-secondary">
            {CURRENCY_SYMBOLS[draft.currency] ?? draft.currency}
          </span>
          <input
            id={id('basePrice')}
            type="number"
            required
            min={minorUnit}
            step={minorUnit}
            value={draft.basePrice}
            onChange={(e) => set({ basePrice: e.target.value }, true)}
            aria-invalid={priceError ? true : undefined}
            aria-describedby={priceError ? id('basePrice-error') : undefined}
            placeholder={(49).toFixed(exponent)}
            className="block w-full border border-control bg-bg py-2 pl-10 pr-3 font-mono text-sm tabular-nums text-text-primary placeholder:text-text-muted focus:border-brand focus:outline-none"
          />
        </div>
        {priceError && (
          <ErrorText id={id('basePrice-error')} className="mt-1.5">
            {priceError}
          </ErrorText>
        )}
      </div>
    </>
  )
}
