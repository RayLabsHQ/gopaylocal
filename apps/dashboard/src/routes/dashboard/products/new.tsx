import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { toast } from 'sonner'
import { api } from '~/lib/api'
import { getActiveTeamId, useSession } from '~/lib/auth'
import { usePermissions } from '~/lib/permissions'
import { useEnv } from '~/lib/env'
import { EnvNotice } from '~/components/env-notice'
import { draftPriceProblem, ProductFields, serverPriceError, type ProductDraft } from '~/components/product-fields'
import { ErrorText } from '~/components/ui/status'

export const Route = createFileRoute('/dashboard/products/new')({
  component: NewProductPage,
})

function NewProductPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: session } = useSession()
  const teamId = getActiveTeamId(session)
  // The product is saved in the mode the sidebar switch is on.
  const { env } = useEnv()

  const { data: usage } = useQuery({
    queryKey: ['billing-usage', teamId],
    queryFn: () => api.billing.usage(teamId),
    enabled: !!teamId,
  })
  // remaining is null when unlimited (Pro, self-hosted): never at the limit.
  const isAtLimit = usage?.remaining != null && usage.remaining <= 0
  const canUpgrade = usage?.billingEnabled !== false && usage?.selfHosted !== true
  // products.create is owner and admin; a member who lands here sees why.
  const { role, can } = usePermissions()
  const cannotCreate = role !== null && !can('products.create')

  const [draft, setDraft] = useState<ProductDraft>({ name: '', url: '', currency: 'USD', basePrice: '' })

  const createProduct = useMutation({
    mutationFn: () =>
      api.products.create(teamId, {
        name: draft.name,
        url: draft.url,
        currency: draft.currency,
        basePrice: parseFloat(draft.basePrice),
        environment: env,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products', teamId] })
      queryClient.invalidateQueries({ queryKey: ['billing-usage', teamId] })
      toast.success('Product created')
      navigate({ to: '/dashboard/products' })
    },
    onError: (err) => {
      if (err.message.includes('limit')) {
        toast.error('Product limit reached', {
          description: 'Upgrade to Pro for unlimited products.',
        })
      } else {
        toast.error('Failed to create product', {
          description: serverPriceError(err) ?? (err.message || 'Please try again.'),
        })
      }
    },
  })

  // The same check and message as the API (createProductSchema).
  const priceProblem = draftPriceProblem(draft)

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (priceProblem) return
    createProduct.mutate()
  }

  return (
    <div>
      <h1 className="font-display text-[32px] font-semibold tracking-tight text-text-primary">New product</h1>
      <p className="mt-1 text-base text-text-secondary">
        Add a product to configure PPP pricing for.
      </p>
      <EnvNotice env={env}>
        {env === 'test'
          ? 'This product will be saved in Test mode. It is listed only while the Live/Test switch in the sidebar is on Test, where you can create test campaigns for it. Switch to Live to add a live product.'
          : 'This product will be saved in Live mode. Switch the Live/Test switch in the sidebar to Test to add a test product instead.'}
      </EnvNotice>

      {isAtLimit && usage && (
        <div className="mt-6 flex max-w-lg items-center gap-3 border border-warning-border bg-warning-light px-4 py-3">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center bg-warning-border">
            <svg className="h-4 w-4 text-warning" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z" />
            </svg>
          </div>
          <div className="flex-1">
            <p className="text-sm font-semibold text-warning">Product limit reached</p>
            <p className="mt-0.5 text-[13px] text-text-primary">
              Your {usage.plan} plan allows {usage.maxProducts} product{usage.maxProducts === 1 ? '' : 's'} ({usage.currentCount}/{usage.maxProducts} used).{' '}
              {canUpgrade && (
                <button
                  type="button"
                  onClick={() => navigate({ to: '/dashboard/settings', search: { tab: 'billing' } })}
                  className="font-medium underline hover:no-underline"
                >
                  Upgrade to Pro for unlimited products
                </button>
              )}
            </p>
          </div>
        </div>
      )}

      {cannotCreate && (
        <p className="mt-6 max-w-lg text-sm text-text-secondary">
          Only the workspace owner or an admin can add products.
        </p>
      )}

      <form onSubmit={handleSubmit} className={`mt-8 max-w-lg space-y-6 ${isAtLimit || cannotCreate ? 'pointer-events-none opacity-40' : ''}`}>
        <ProductFields
          draft={draft}
          onChange={setDraft}
          serverError={createProduct.error}
          onFieldChange={() => createProduct.reset()}
          idPrefix="new-product"
        />

        {/* Error */}
        {createProduct.error && !serverPriceError(createProduct.error) && (
          <ErrorText>
            {createProduct.error.message || 'Failed to create product.'}
          </ErrorText>
        )}

        {/* Actions */}
        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={createProduct.isPending || cannotCreate}
            className="bg-brand px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand/90 disabled:opacity-50"
          >
            {createProduct.isPending ? 'Creating…' : 'Create product'}
          </button>
          <button
            type="button"
            onClick={() => navigate({ to: '/dashboard/products' })}
            className="border border-border px-4 py-2 text-sm font-medium text-text-primary transition-colors hover:bg-surface"
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  )
}
