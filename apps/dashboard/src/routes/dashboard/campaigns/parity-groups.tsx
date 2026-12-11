import { createFileRoute, Link } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { COUNTRY_NAMES, countriesInSeveralGroups, DEFAULT_PARITY_TIERS, groupsLosingCountries } from '@gopaylocal/shared'
import { COUNTRY_CURRENCY } from '@gopaylocal/shared/currency'
import { api, type ParityGroup } from '~/lib/api'
import { getActiveTeamId, useSession } from '~/lib/auth'
import { usePermissions } from '~/lib/permissions'
import { btnPrimary, btnSecondary, PageHeader, SectionTitle, Spinner } from '~/components/ui/page'
import { SidePanel, SidePanelBody, SidePanelFooter } from '~/components/ui/side-panel'
import { ErrorText, ToneIcon } from '~/components/ui/status'

export const Route = createFileRoute('/dashboard/campaigns/parity-groups')({
  component: ParityGroupsPage,
})

// ── Countries ────────────────────────────────────────────────────────────────

const regionNames = typeof Intl !== 'undefined' && 'DisplayNames' in Intl ? new Intl.DisplayNames(['en'], { type: 'region' }) : null

function countryName(code: string): string {
  return COUNTRY_NAMES[code] ?? regionNames?.of(code) ?? code
}

function flag(code: string): string {
  return /^[A-Z]{2}$/.test(code) ? String.fromCodePoint(...[...code].map((c) => 0x1f1a5 + c.charCodeAt(0))) : ''
}

/** Every country a visitor can come from that GoPayLocal knows, by name. */
const ALL_COUNTRIES = [...new Set([...Object.keys(COUNTRY_CURRENCY), ...Object.keys(COUNTRY_NAMES)])]
  .filter((c) => /^[A-Z]{2}$/.test(c))
  .map((code) => ({ code, name: countryName(code) }))
  .sort((a, b) => a.name.localeCompare(b.name))

// ── Page ─────────────────────────────────────────────────────────────────────

function ParityGroupsPage() {
  const { data: session } = useSession()
  const teamId = getActiveTeamId(session)
  // Parity groups are workspace-wide: changing them is parityGroups.manage
  // (owner and admin); everyone can read them.
  const { can } = usePermissions()
  const canManage = can('parityGroups.manage')
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState<ParityGroup | 'new' | null>(null)

  const { data: groups, isPending, error, refetch } = useQuery({
    queryKey: ['parity-groups', teamId],
    queryFn: () => api.parityGroups.list(teamId),
    enabled: !!teamId,
  })
  const { data: campaigns = [] } = useQuery({
    queryKey: ['campaigns', teamId, 'all'],
    queryFn: () => api.campaigns.list(teamId),
    enabled: !!teamId,
  })
  const groupCampaigns = campaigns.filter((c) => c.pricingMode === 'group').length
  const customCampaigns = campaigns.filter((c) => c.pricingMode === 'custom').length

  const seed = useMutation({
    mutationFn: () => api.parityGroups.seedDefaults(teamId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['parity-groups', teamId] })
      toast.success('The default tiers are now your own groups')
    },
    onError: (err) => toast.error("Couldn't copy the default tiers", { description: err.message }),
  })

  const list = groups ?? []
  const overlaps = useMemo(() => countriesInSeveralGroups(list), [list])
  const covered = new Set(list.flatMap((g) => g.countries))
  const uncovered = ALL_COUNTRIES.filter((c) => !covered.has(c.code))

  return (
    <div className="flex max-w-[1080px] flex-col gap-6">
      <nav aria-label="Breadcrumb" className="text-[13px] text-text-secondary">
        <Link to="/dashboard/campaigns" className="hover:text-text-primary hover:underline">
          Campaigns
        </Link>{' '}
        / <span className="text-text-muted">Parity groups</span>
      </nav>
      <PageHeader
        title="Parity groups"
        description="Your own discount tiers: each group gives its countries one discount, capped by each campaign's max discount. They are shared by every campaign in the workspace."
        actions={
          canManage &&
          list.length > 0 && (
            <button type="button" onClick={() => setEditing('new')} className={btnPrimary}>
              Add group
            </button>
          )
        }
      />

      <UsedBy groupCampaigns={groupCampaigns} customCampaigns={customCampaigns} hasOwnGroups={list.length > 0} />

      {isPending ? (
        <Spinner className="h-64" />
      ) : error ? (
        <div className="flex flex-col items-center gap-3 border border-border bg-panel px-6 py-14">
          <ErrorText>Couldn't load the parity groups.</ErrorText>
          <button type="button" onClick={() => refetch()} className="text-[13px] font-medium text-brand-text hover:underline">
            Try again
          </button>
        </div>
      ) : list.length === 0 ? (
        <DefaultTiers
          canManage={canManage}
          seeding={seed.isPending}
          onSeed={() => seed.mutate()}
          onAddGroup={() => setEditing('new')}
        />
      ) : (
        <>
          <div className="overflow-x-auto border border-border bg-panel [contain:inline-size]">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-text-muted">
                  <th scope="col" className="px-6 py-3 font-semibold">Group</th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">Discount</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Countries</th>
                  {canManage && <th scope="col" className="w-0 px-6 py-3"><span className="sr-only">Actions</span></th>}
                </tr>
              </thead>
              <tbody>
                {list.map((g) => (
                  <tr key={g.id} className="border-b border-border last:border-b-0">
                    <td className="px-6 py-3.5 font-semibold text-text-primary">{g.name}</td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right font-mono tabular-nums text-text-primary">{g.discountPercent}%</td>
                    <td className="px-4 py-3.5">
                      <CountrySummary codes={g.countries} />
                    </td>
                    {canManage && (
                      <td className="whitespace-nowrap px-6 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => setEditing(g)}
                          aria-label={`Edit ${g.name}`}
                          className="text-[13px] font-medium text-brand-text hover:underline"
                        >
                          Edit
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {overlaps.size > 0 && (
            <p className="flex items-start gap-2.5 border border-warning-border bg-warning-light px-4 py-3 text-[13px] text-text-primary">
              <ToneIcon tone="warn" className="mt-0.5 h-3.5 w-3.5" />
              <span>
                {[...overlaps.keys()].map(countryName).join(', ')} {overlaps.size === 1 ? 'is' : 'are'} in more than one group. The group
                listed first applies. Saving a group here moves its countries out of the others.
              </span>
            </p>
          )}

          <details className="border border-border bg-panel px-6 py-4 text-[13px] text-text-secondary">
            <summary className="cursor-pointer text-text-primary">
              {uncovered.length} {uncovered.length === 1 ? 'country is' : 'countries are'} in no group and get no group discount
            </summary>
            <p className="mt-3 leading-relaxed">{uncovered.map((c) => c.name).join(', ')}</p>
          </details>
        </>
      )}

      {editing && (
        <ParityGroupPanel
          key={editing === 'new' ? 'new' : editing.id}
          teamId={teamId}
          group={editing === 'new' ? null : editing}
          groups={list}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}

function UsedBy({ groupCampaigns, customCampaigns, hasOwnGroups }: { groupCampaigns: number; customCampaigns: number; hasOwnGroups: boolean }) {
  const n = (count: number, what: string) => `${count === 0 ? 'no' : count} ${what} campaign${count === 1 ? '' : 's'}`
  return (
    <p className="text-[13px] leading-relaxed text-text-secondary">
      {hasOwnGroups
        ? `Used by ${n(groupCampaigns, 'Group-based tiers')}, and by ${n(customCampaigns, 'Custom per-country')} for countries without their own percentage.`
        : `${groupCampaigns === 0 ? 'No Group-based tiers campaign uses' : groupCampaigns === 1 ? '1 Group-based tiers campaign uses' : `${groupCampaigns} Group-based tiers campaigns use`} the default tiers below. Custom per-country campaigns give 0% to countries without their own percentage while there are no groups.`}{' '}
      PPP Factor campaigns don't use parity groups.
    </p>
  )
}

function CountrySummary({ codes }: { codes: readonly string[] }) {
  if (codes.length === 0) return <span className="text-[13px] text-text-muted">No countries</span>
  const shown = codes.slice(0, 8)
  return (
    <span className="text-[13px] text-text-secondary" title={codes.map(countryName).join(', ')}>
      <span className="text-text-primary tabular-nums">{codes.length}</span>{' '}
      <span className="font-mono">
        {shown.join(' ')}
        {codes.length > shown.length && ` +${codes.length - shown.length}`}
      </span>
    </span>
  )
}

function DefaultTiers({
  canManage,
  seeding,
  onSeed,
  onAddGroup,
}: {
  canManage: boolean
  seeding: boolean
  onSeed: () => void
  onAddGroup: () => void
}) {
  return (
    <div className="flex flex-col gap-4">
      <div className="border border-border bg-panel">
        <div className="border-b border-border px-6 py-5">
          <SectionTitle>Default tiers</SectionTitle>
          <p className="mt-1 max-w-2xl text-[13px] text-text-secondary">
            This workspace has no parity groups of its own, so Group-based tiers campaigns use these five. To change them, copy them in
            as your own groups and edit those.
          </p>
        </div>
        <table className="w-full text-sm">
          <tbody>
            {DEFAULT_PARITY_TIERS.map((t) => (
              <tr key={t.name} className="border-b border-border last:border-b-0">
                <td className="px-6 py-3 font-semibold text-text-primary">{t.name}</td>
                <td className="whitespace-nowrap px-4 py-3 text-right font-mono tabular-nums text-text-primary">{t.discountPercent}%</td>
                <td className="px-6 py-3">
                  <CountrySummary codes={t.countries} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {canManage && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={onSeed} disabled={seeding} className={btnPrimary}>
            {seeding ? 'Copying…' : 'Copy the default tiers'}
          </button>
          <button type="button" onClick={onAddGroup} className={btnSecondary}>
            Start from an empty group
          </button>
        </div>
      )}
    </div>
  )
}

// ── Edit panel ───────────────────────────────────────────────────────────────

function ParityGroupPanel({
  teamId,
  group,
  groups,
  onClose,
}: {
  teamId: string
  /** null: a new group. */
  group: ParityGroup | null
  groups: ParityGroup[]
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [name, setName] = useState(group?.name ?? '')
  const [discount, setDiscount] = useState(group ? String(group.discountPercent) : '')
  const [selected, setSelected] = useState<Set<string>>(() => new Set(group?.countries ?? []))
  const [search, setSearch] = useState('')
  const [onlySelected, setOnlySelected] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  // Which other group each country is in now, to show and to move it from.
  const groupOf = useMemo(() => {
    const m = new Map<string, string>()
    for (const g of groups) if (g.id !== group?.id) for (const c of g.countries) if (!m.has(c)) m.set(c, g.name)
    return m
  }, [groups, group?.id])

  const discountNumber = Number(discount)
  const discountProblem =
    discount.trim() === '' ? 'Enter a discount.' : !Number.isFinite(discountNumber) || discountNumber < 0 || discountNumber > 100 ? 'A discount is 0 to 100%.' : null
  const nameProblem = name.trim() === '' ? 'Enter a name.' : null
  const countries = [...selected].sort()
  const moves = groupsLosingCountries(groups, group?.id ?? null, countries)
  const movedCount = countries.filter((c) => groupOf.has(c)).length
  const firstGroup = groups.length === 0

  const save = useMutation({
    mutationFn: async () => {
      let id = group?.id
      if (!id) {
        const sortOrder = groups.reduce((max, g) => Math.max(max, g.sortOrder), 0) + 1
        id = (await api.parityGroups.create(teamId, { name: name.trim(), discountPercent: discountNumber, sortOrder })).id
      } else if (name.trim() !== group!.name || discountNumber !== group!.discountPercent) {
        await api.parityGroups.update(teamId, id, { name: name.trim(), discountPercent: discountNumber })
      }
      const before = [...(group?.countries ?? [])].sort().join(',')
      if (countries.join(',') !== before) await api.parityGroups.setCountries(teamId, id, countries)
      // Added to this group first, then taken out of the others: if a step
      // fails, a country is in two groups for a while, never in none.
      for (const m of moves) await api.parityGroups.setCountries(teamId, m.id, m.countries)
    },
    onSuccess: () => {
      toast.success(group ? 'Group saved' : 'Group added')
      onClose()
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['parity-groups', teamId] }),
  })

  const remove = useMutation({
    mutationFn: () => api.parityGroups.delete(teamId, group!.id),
    onSuccess: () => {
      toast.success('Group deleted')
      onClose()
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['parity-groups', teamId] }),
  })

  const q = search.trim().toLowerCase()
  const shown = ALL_COUNTRIES.filter(
    (c) => (!onlySelected || selected.has(c.code)) && (q === '' || c.name.toLowerCase().includes(q) || c.code.toLowerCase() === q),
  )
  const toggle = (code: string) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(code)) next.delete(code)
      else next.add(code)
      return next
    })

  const busy = save.isPending || remove.isPending

  return (
    <SidePanel open onClose={() => !busy && onClose()} labelledBy="parity-group-title" wide>
      <form
        className="flex min-h-0 flex-1 flex-col"
        onSubmit={(e) => {
          e.preventDefault()
          if (!nameProblem && !discountProblem) save.mutate()
        }}
      >
        <div className="border-b border-border px-5 py-4 sm:px-6">
          <h2 id="parity-group-title" className="font-display text-lg font-semibold text-text-primary">
            {group ? 'Edit group' : 'Add group'}
          </h2>
          {group && <p className="mt-0.5 truncate text-[13px] text-text-muted">{group.name}</p>}
        </div>

        <SidePanelBody className="space-y-6">
          {firstGroup && (
            <p className="flex items-start gap-2.5 border border-warning-border bg-warning-light px-4 py-3 text-[13px] leading-relaxed text-text-primary">
              <ToneIcon tone="warn" className="mt-0.5 h-3.5 w-3.5" />
              <span>
                Once this group is saved, Group-based tiers campaigns use only your own groups, not the default tiers: a country in none of
                them gets no discount. To keep the default tiers and change them, cancel and copy them instead.
              </span>
            </p>
          )}

          <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
            <div>
              <label htmlFor="parity-group-name" className="block text-sm font-medium text-text-primary">
                Name
              </label>
              <input
                id="parity-group-name"
                value={name}
                maxLength={100}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Latin America"
                className="mt-1 block w-full border border-control bg-bg px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-brand focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="parity-group-discount" className="block text-sm font-medium text-text-primary">
                Discount (%)
              </label>
              <input
                id="parity-group-discount"
                type="number"
                min={0}
                max={100}
                step="any"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
                placeholder="35"
                aria-invalid={discount !== '' && discountProblem ? true : undefined}
                className="mt-1 block w-full border border-control bg-bg px-3 py-2 font-mono text-sm tabular-nums text-text-primary placeholder:text-text-muted focus:border-brand focus:outline-none"
              />
            </div>
          </div>
          <p className="-mt-3 text-[13px] text-text-secondary">
            {discount !== '' && discountProblem ? (
              <span className="text-error">{discountProblem}</span>
            ) : (
              "Each campaign caps it at the campaign's own max discount."
            )}
          </p>

          <fieldset>
            <legend className="text-sm font-medium text-text-primary">
              Countries <span className="font-normal tabular-nums text-text-secondary">· {selected.size} chosen</span>
            </legend>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search countries"
                aria-label="Search countries"
                className="min-w-0 flex-1 border border-control bg-bg px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-brand focus:outline-none"
              />
              <label className="flex items-center gap-2 text-[13px] text-text-secondary">
                <input type="checkbox" checked={onlySelected} onChange={(e) => setOnlySelected(e.target.checked)} className="accent-brand" />
                Chosen only
              </label>
            </div>
            <div className="mt-2 max-h-[380px] overflow-y-auto border border-border">
              {shown.length === 0 ? (
                <p className="px-4 py-6 text-center text-[13px] text-text-muted">No country matches.</p>
              ) : (
                shown.map((c) => {
                  const other = groupOf.get(c.code)
                  return (
                    <label
                      key={c.code}
                      className="flex cursor-pointer items-center gap-3 border-b border-border px-4 py-2 last:border-b-0 hover:bg-surface"
                    >
                      <input type="checkbox" checked={selected.has(c.code)} onChange={() => toggle(c.code)} className="accent-brand" />
                      <span aria-hidden="true">{flag(c.code)}</span>
                      <span className="text-sm text-text-primary">{c.name}</span>
                      <span className="font-mono text-xs text-text-muted">{c.code}</span>
                      {other && (
                        <span className="ml-auto truncate text-xs text-text-muted">
                          {selected.has(c.code) ? `moves from ${other}` : `in ${other}`}
                        </span>
                      )}
                    </label>
                  )
                })
              )}
            </div>
            {movedCount > 0 && (
              <p className="mt-2 text-[13px] text-text-secondary">
                {movedCount} {movedCount === 1 ? 'country moves' : 'countries move'} here from{' '}
                {moves.length === 1 ? 'another group' : `${moves.length} other groups`} when you save.
              </p>
            )}
          </fieldset>

          <p className="text-[13px] leading-relaxed text-text-secondary">
            The banner serves the new discounts within about a minute. Campaigns where Dodo charges the country price get their new prices
            at the next 10-minute run.
          </p>

          {save.error && <ErrorText>{save.error.message || "Couldn't save the group."}</ErrorText>}

          {group && (
            <section className="border-t border-border pt-6">
              <h3 className="text-sm font-semibold text-text-primary">Delete group</h3>
              {!confirmDelete ? (
                <>
                  <p className="mt-1 text-[13px] leading-relaxed text-text-secondary">
                    {groups.length === 1
                      ? 'This is your only group: Group-based tiers campaigns go back to the default tiers.'
                      : `Its ${group.countries.length} ${group.countries.length === 1 ? 'country is' : 'countries are'} then in no group and get no group discount.`}
                  </p>
                  <button type="button" onClick={() => setConfirmDelete(true)} className={`${btnSecondary} mt-3`}>
                    Delete group
                  </button>
                </>
              ) : (
                <div className="mt-3 border border-error-border bg-error-light p-4">
                  <p className="text-sm font-semibold text-text-primary">Delete "{group.name}"?</p>
                  <div className="mt-3 flex gap-3">
                    <button
                      type="button"
                      onClick={() => remove.mutate()}
                      disabled={busy}
                      className="bg-brand px-3 py-1.5 text-[13px] font-medium text-white hover:bg-brand/90 disabled:opacity-50"
                    >
                      {remove.isPending ? 'Deleting…' : 'Yes, delete'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="border border-border px-3 py-1.5 text-[13px] font-medium text-text-primary hover:bg-surface"
                    >
                      Cancel
                    </button>
                  </div>
                  {remove.error && <ErrorText className="mt-3">{remove.error.message || "Couldn't delete the group."}</ErrorText>}
                </div>
              )}
            </section>
          )}
        </SidePanelBody>

        <SidePanelFooter>
          <button type="button" onClick={onClose} disabled={busy} className={btnSecondary}>
            Cancel
          </button>
          <button type="submit" disabled={busy || !!nameProblem || !!discountProblem} className={btnPrimary}>
            {save.isPending ? 'Saving…' : group ? 'Save' : 'Add group'}
          </button>
        </SidePanelFooter>
      </form>
    </SidePanel>
  )
}
