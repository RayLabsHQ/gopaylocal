import { useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api, ApiError, type WebflowSite, type WebflowSiteSettings, type WebflowStatus } from '~/lib/api'
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '~/components/ui/dialog'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '~/components/ui/select'
import { ErrorText, Status } from '~/components/ui/status'
import { btnPrimary, btnSecondary, LogoTile } from '~/components/integrations/parts'

// Webflow on the Integrations page: connect GoPayLocal's Webflow app, then add
// the banner to each site the Webflow user chose (apps/api/src/routes/webflow.ts).
// Nothing shows on a site until its owner publishes it in Webflow.

const ANY_PRODUCT = '__any__'

function publishNote(siteName: string) {
  return `Publish ${siteName} in Webflow to make the change live.`
}

function errorMessage(err: unknown): string {
  return err instanceof Error && err.message ? err.message : 'Something went wrong. Try again.'
}

export function WebflowCard({ teamId, status, canManage }: { teamId: string; status: WebflowStatus; canManage: boolean }) {
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState<string | null>(null)
  const [confirmDisconnect, setConfirmDisconnect] = useState(false)
  const active = status.connected && status.status === 'active'

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['webflow', teamId] })
    queryClient.invalidateQueries({ queryKey: ['webflow-sites', teamId] })
  }

  const connect = useMutation({
    mutationFn: () => api.webflow.authorize(teamId),
    onSuccess: ({ url }) => window.location.assign(url),
  })

  const sitesQuery = useQuery({
    queryKey: ['webflow-sites', teamId],
    queryFn: () => api.webflow.sites(teamId),
    enabled: active && canManage,
    retry: false,
  })
  // The API records a refused token; reload the status to show "reconnect".
  const refused = sitesQuery.error instanceof ApiError && sitesQuery.error.data.code === 'webflow_reconnect'
  useEffect(() => {
    if (refused) queryClient.invalidateQueries({ queryKey: ['webflow', teamId] })
  }, [refused, queryClient, teamId])

  const disconnect = useMutation({
    mutationFn: () => api.webflow.disconnect(teamId),
    onSuccess: (result) => {
      setConfirmDisconnect(false)
      refresh()
      if (result.notRemoved.length > 0) {
        toast.warning(
          `Webflow is disconnected, but the banner is still on ${result.notRemoved.map((s) => s.siteName).join(', ')}. Remove the GoPayLocal app from those sites in Webflow.`,
          { duration: 15000 },
        )
      } else {
        toast.success(result.publishNeeded ? 'Webflow is disconnected. Publish your sites in Webflow to take the banner off.' : 'Webflow is disconnected.')
      }
    },
  })

  return (
    <div id="webflow" className="scroll-mt-6 border border-border bg-panel">
      <div className="flex flex-wrap items-center gap-3.5 px-5 py-4">
        <LogoTile src="/logos/webflow.svg" />
        <div className="min-w-0 flex-1">
          <p className="font-display text-[15px] font-semibold text-text-primary">Webflow</p>
          <p className="text-[13px] text-text-muted">Adds the banner to your Webflow sites, so there's no code to paste.</p>
        </div>
        {!status.connected ? (
          canManage ? (
            <button type="button" onClick={() => connect.mutate()} disabled={connect.isPending} className={btnSecondary}>
              {connect.isPending ? 'Opening Webflow…' : 'Connect Webflow'}
            </button>
          ) : (
            <span className="text-[13px] text-text-muted">An owner or admin can connect it.</span>
          )
        ) : status.status === 'reconnect' ? (
          <Status tone="warn" colorText>
            Needs reconnecting
          </Status>
        ) : (
          <Status tone="ok">Connected</Status>
        )}
      </div>

      {connect.error && (
        <div className="border-t border-border px-5 py-3">
          <ErrorText>{errorMessage(connect.error)}</ErrorText>
        </div>
      )}

      {status.connected && status.status === 'reconnect' && (
        <div className="flex flex-wrap items-center gap-3 border-t border-border px-5 py-3.5">
          <p className="min-w-0 flex-1 text-sm text-text-secondary">
            Webflow no longer accepts GoPayLocal's access, so the sites below can't be changed. Sites that have the banner keep showing it.
          </p>
          {canManage && (
            <button type="button" onClick={() => connect.mutate()} disabled={connect.isPending} className={btnPrimary}>
              Connect again
            </button>
          )}
        </div>
      )}

      {status.connected && (
        <div className="border-t border-border">
          {canManage && active ? (
            sitesQuery.isPending ? (
              <p className="px-5 py-4 text-sm text-text-muted" role="status">
                Loading your Webflow sites…
              </p>
            ) : sitesQuery.isError ? (
              <div className="flex flex-wrap items-center gap-3 px-5 py-4">
                <ErrorText className="min-w-0 flex-1">{errorMessage(sitesQuery.error)}</ErrorText>
                <button type="button" onClick={() => sitesQuery.refetch()} className={btnSecondary}>
                  Try again
                </button>
              </div>
            ) : sitesQuery.data.length === 0 ? (
              <p className="px-5 py-4 text-sm text-text-secondary">
                Webflow gave GoPayLocal no sites. Connect again and choose the sites when Webflow asks.
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {sitesQuery.data.map((site) => (
                  <SiteRow
                    key={site.id}
                    teamId={teamId}
                    site={site}
                    editing={editing === site.id}
                    onEdit={() => setEditing(editing === site.id ? null : site.id)}
                    onDone={() => {
                      setEditing(null)
                      refresh()
                    }}
                  />
                ))}
              </ul>
            )
          ) : status.sites.length === 0 ? (
            <p className="px-5 py-4 text-sm text-text-secondary">The banner isn't on any Webflow site yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {status.sites.map((site) => (
                <li key={site.siteId} className="flex items-center gap-3 px-5 py-3">
                  <p className="min-w-0 flex-1 truncate text-sm font-medium text-text-primary">{site.siteName}</p>
                  {site.publicKeyId ? <Status tone="ok">Banner added</Status> : <Status tone="warn">Its key was revoked</Status>}
                </li>
              ))}
            </ul>
          )}

          <div className="flex flex-wrap items-center gap-3 border-t border-border px-5 py-3">
            <p className="min-w-0 flex-1 text-[13px] text-text-muted">
              {status.connectedBy?.name ? `Connected by ${status.connectedBy.name}. ` : ''}
              If a campaign limits the domains it shows on, add your Webflow site's domain to it.
            </p>
            {canManage && (
              <button
                type="button"
                onClick={() => {
                  disconnect.reset()
                  setConfirmDisconnect(true)
                }}
                className={btnSecondary}
              >
                Disconnect
              </button>
            )}
          </div>
        </div>
      )}

      <Dialog open={confirmDisconnect} onOpenChange={(open) => !open && !disconnect.isPending && setConfirmDisconnect(false)}>
        <DialogHeader>
          <DialogTitle>Disconnect Webflow?</DialogTitle>
          <DialogDescription>
            GoPayLocal removes its banner from every Webflow site it added it to and gives up its access to Webflow. The
            banner stays on a site until you publish it in Webflow.
          </DialogDescription>
        </DialogHeader>
        {disconnect.error && <ErrorText>{errorMessage(disconnect.error)}</ErrorText>}
        <DialogFooter>
          <button type="button" onClick={() => setConfirmDisconnect(false)} disabled={disconnect.isPending} className={btnSecondary}>
            Cancel
          </button>
          <button type="button" onClick={() => disconnect.mutate()} disabled={disconnect.isPending} className={btnPrimary}>
            {disconnect.isPending ? 'Disconnecting…' : 'Disconnect'}
          </button>
        </DialogFooter>
      </Dialog>
    </div>
  )
}

function SiteRow({
  teamId,
  site,
  editing,
  onEdit,
  onDone,
}: {
  teamId: string
  site: WebflowSite
  editing: boolean
  onEdit: () => void
  onDone: () => void
}) {
  const installed = site.installed
  const remove = useMutation({
    mutationFn: () => api.webflow.remove(teamId, site.id),
    onSuccess: () => {
      toast.success(`Banner removed. ${publishNote(site.name)}`)
      onDone()
    },
  })

  return (
    <li className="px-5 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-text-primary">{site.name}</p>
          {site.domains.length > 0 && <p className="truncate text-[13px] text-text-muted">{site.domains.join(', ')}</p>}
        </div>
        {installed ? (
          installed.publicKeyId ? (
            <Status tone="ok">Banner added</Status>
          ) : (
            <Status tone="warn">Its key was revoked</Status>
          )
        ) : (
          <Status tone="off">Not added</Status>
        )}
        <button type="button" onClick={onEdit} aria-expanded={editing} className={btnSecondary}>
          {installed ? 'Change' : 'Add banner'}
        </button>
        {installed && (
          <button type="button" onClick={() => remove.mutate()} disabled={remove.isPending} className={btnSecondary}>
            {remove.isPending ? 'Removing…' : 'Remove'}
          </button>
        )}
      </div>
      {remove.error && <ErrorText className="mt-2">{errorMessage(remove.error)}</ErrorText>}
      {editing && <SiteForm teamId={teamId} site={site} onDone={onDone} />}
    </li>
  )
}

function SiteForm({ teamId, site, onDone }: { teamId: string; site: WebflowSite; onDone: () => void }) {
  const { data: keys, isPending: keysPending } = useQuery({
    queryKey: ['api-keys', teamId],
    queryFn: () => api.team.apiKeys(teamId),
  })
  const { data: products } = useQuery({
    queryKey: ['products', teamId, 'all'],
    queryFn: () => api.products.list(teamId),
  })
  const publicKeys = (keys ?? []).filter((k) => k.keyType === 'public' && k.fullKey)

  const installed = site.installed
  const [publicKeyId, setPublicKeyId] = useState<string | null>(installed?.publicKeyId ?? null)
  const [productId, setProductId] = useState<string>(installed?.productId ?? ANY_PRODUCT)
  const [noStorage, setNoStorage] = useState(installed?.noStorage ?? false)
  const chosenKey = publicKeyId ?? publicKeys[0]?.id ?? null

  const save = useMutation({
    mutationFn: (settings: WebflowSiteSettings) => api.webflow.install(teamId, site.id, settings),
    onSuccess: () => {
      toast.success(`Saved. ${publishNote(site.name)}`, { duration: 10000 })
      onDone()
    },
  })

  if (keysPending) {
    return (
      <p className="mt-3 text-sm text-text-muted" role="status">
        Loading your keys…
      </p>
    )
  }
  if (publicKeys.length === 0) {
    return (
      <p className="mt-3 text-sm text-text-secondary">
        The banner needs a public key.{' '}
        <Link to="/dashboard/settings" search={{ tab: 'api-keys' }} className="font-medium text-brand-text underline">
          Create one in Settings
        </Link>
        , then come back.
      </p>
    )
  }

  const fieldId = (name: string) => `webflow-${site.id}-${name}`
  return (
    <form
      className="mt-3 flex flex-col gap-3 border border-border bg-surface p-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (!chosenKey) return
        save.mutate({ publicKeyId: chosenKey, productId: productId === ANY_PRODUCT ? null : productId, noStorage })
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={fieldId('key')} className="block text-sm font-medium text-text-primary">
            Public key
          </label>
          <Select value={chosenKey ?? undefined} onValueChange={setPublicKeyId}>
            <SelectTrigger id={fieldId('key')} className="mt-1 w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {publicKeys.map((k) => (
                  <SelectItem key={k.id} value={k.id}>
                    {k.name} ({k.keyPrefix})
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
        <div>
          <label htmlFor={fieldId('product')} className="block text-sm font-medium text-text-primary">
            Product
          </label>
          <Select value={productId} onValueChange={setProductId}>
            <SelectTrigger id={fieldId('product')} className="mt-1 w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value={ANY_PRODUCT}>Any product</SelectItem>
                {(products ?? []).map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
      </div>
      <label className="flex items-center gap-2 text-sm text-text-primary">
        <input type="checkbox" checked={noStorage} onChange={(e) => setNoStorage(e.target.checked)} className="accent-brand" />
        Store nothing in visitors' browsers
      </label>
      {save.error && <ErrorText>{errorMessage(save.error)}</ErrorText>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={save.isPending || !chosenKey} className={btnPrimary}>
          {save.isPending ? 'Saving…' : installed ? 'Save' : 'Add banner'}
        </button>
        <p className="text-[13px] text-text-muted">It goes live when you publish the site in Webflow.</p>
      </div>
    </form>
  )
}
