import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { toast } from 'sonner'
import { api, ApiError, type Campaign, type Product } from '~/lib/api'
import { usePermissions } from '~/lib/permissions'
import { draftPriceProblem, ProductFields, serverPriceError, type ProductDraft } from '~/components/product-fields'
import { btnPrimary, btnSecondary } from '~/components/ui/page'
import { SidePanel, SidePanelBody, SidePanelFooter } from '~/components/ui/side-panel'
import { ErrorText } from '~/components/ui/status'

const toDraft = (p: Product): ProductDraft => ({ name: p.name, url: p.url, currency: p.currency, basePrice: String(p.basePrice) })

/**
 * Edit a product's name, URL, currency and full price, or delete it. Editing is
 * products.update (owner, admin, and a member for the products they can work
 * on); deleting is products.delete (owner and admin). The API refuses to delete
 * a product that still has campaigns (409 product_in_use), and so does this panel.
 */
export function EditProductPanel({
  teamId,
  product,
  campaigns,
  onClose,
}: {
  teamId: string
  product: Product
  /** This product's campaigns. */
  campaigns: Campaign[]
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const canEdit = can('products.update')
  const canDelete = can('products.delete')
  const [draft, setDraft] = useState<ProductDraft>(() => toDraft(product))
  const [confirmDelete, setConfirmDelete] = useState(false)

  const priceChanged = draft.currency !== product.currency || Number(draft.basePrice) !== product.basePrice
  const changed = draft.name !== product.name || draft.url !== product.url || priceChanged
  const dodoPrices = campaigns.some((c) => c.discountDelivery === 'provider_price')

  const save = useMutation({
    mutationFn: () =>
      api.products.update(teamId, product.id, {
        name: draft.name,
        url: draft.url,
        currency: draft.currency,
        basePrice: parseFloat(draft.basePrice),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products', teamId] })
      queryClient.invalidateQueries({ queryKey: ['product', teamId, product.id] })
      toast.success('Product saved')
      onClose()
    },
  })

  const remove = useMutation({
    mutationFn: () => api.products.delete(teamId, product.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products', teamId] })
      queryClient.invalidateQueries({ queryKey: ['billing-usage', teamId] })
      toast.success('Product deleted')
      onClose()
    },
  })

  const deleteError =
    remove.error instanceof ApiError && remove.error.data?.code === 'product_in_use'
      ? "Delete this product's campaigns first."
      : remove.error
        ? remove.error.message || "Couldn't delete the product."
        : null

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!changed || draftPriceProblem(draft)) return
    save.mutate()
  }

  return (
    <SidePanel open onClose={onClose} labelledBy="edit-product-title">
      <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
        <div className="border-b border-border px-5 py-4 sm:px-6">
          <h2 id="edit-product-title" className="font-display text-lg font-semibold text-text-primary">
            Edit product
          </h2>
          <p className="mt-0.5 truncate text-[13px] text-text-muted">{product.name}</p>
        </div>

        <SidePanelBody className="space-y-6">
          <fieldset disabled={!canEdit} className="space-y-6 disabled:opacity-60">
            <ProductFields
              draft={draft}
              onChange={setDraft}
              serverError={save.error}
              onFieldChange={() => save.reset()}
              idPrefix="edit-product"
            />
          </fieldset>

          {priceChanged && campaigns.length > 0 && (
            <p className="text-[13px] leading-relaxed text-text-secondary">
              {campaigns.length === 1 ? 'Its campaign uses' : `Its ${campaigns.length} campaigns use`} the new price once you save.
              {dodoPrices && ' Set the same price on the Dodo product too: the country prices Dodo charges are written again at the next 10-minute run once the two prices match.'}
            </p>
          )}

          {save.error && !serverPriceError(save.error) && <ErrorText>{save.error.message || "Couldn't save the product."}</ErrorText>}

          {canDelete && (
            <section className="border-t border-border pt-6">
              <h3 className="text-sm font-semibold text-text-primary">Delete product</h3>
              {campaigns.length > 0 ? (
                <p className="mt-1 text-[13px] leading-relaxed text-text-secondary">
                  {campaigns.length === 1
                    ? 'This product has a campaign. Delete the campaign first, then the product.'
                    : `This product has ${campaigns.length} campaigns. Delete them first, then the product.`}
                </p>
              ) : !confirmDelete ? (
                <>
                  <p className="mt-1 text-[13px] leading-relaxed text-text-secondary">Removes the product from GoPayLocal. Nothing changes in your payment platform.</p>
                  <button type="button" onClick={() => setConfirmDelete(true)} className={`${btnSecondary} mt-3`}>
                    Delete product
                  </button>
                </>
              ) : (
                <div className="mt-3 border border-error-border bg-error-light p-4">
                  <p className="text-sm font-semibold text-text-primary">Delete "{product.name}"?</p>
                  <p className="mt-1 text-[13px] text-text-secondary">This can't be undone.</p>
                  <div className="mt-3 flex gap-3">
                    <button
                      type="button"
                      onClick={() => remove.mutate()}
                      disabled={remove.isPending}
                      className="bg-brand px-3 py-1.5 text-[13px] font-medium text-white hover:bg-brand/90 disabled:opacity-50"
                    >
                      {remove.isPending ? 'Deleting…' : 'Yes, delete'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDelete(false)
                        remove.reset()
                      }}
                      className="border border-border px-3 py-1.5 text-[13px] font-medium text-text-primary hover:bg-surface"
                    >
                      Cancel
                    </button>
                  </div>
                  {deleteError && <ErrorText className="mt-3">{deleteError}</ErrorText>}
                </div>
              )}
            </section>
          )}
        </SidePanelBody>

        <SidePanelFooter>
          <button type="button" onClick={onClose} className={btnSecondary}>
            {canEdit ? 'Cancel' : 'Close'}
          </button>
          {canEdit && (
            <button type="submit" disabled={!changed || save.isPending || draftPriceProblem(draft) !== null} className={btnPrimary}>
              {save.isPending ? 'Saving…' : 'Save'}
            </button>
          )}
        </SidePanelFooter>
      </form>
    </SidePanel>
  )
}
