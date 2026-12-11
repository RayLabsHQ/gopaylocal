import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { toast } from 'sonner'
import { resolveRole, type WorkspaceRole } from '@gopaylocal/shared'
import { organization } from '~/lib/auth'
import type { TeamMember } from '~/lib/api'
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '~/components/ui/dialog'
import { Menu, type MenuItem } from '~/components/ui/menu'
import { btnPrimary, btnSecondary } from '~/components/ui/page'
import { ErrorText } from '~/components/ui/status'

// Role changes, removing someone, cancelling an invitation, renaming and
// leaving go to Better Auth's /organization/* routes, which authorize them with
// roles generated from the shared permission table (apps/api/src/auth.ts,
// BETTER_AUTH_STATEMENTS). Better Auth also keeps one owner at all times: the
// last owner can't step down, be removed or leave.

/** Sidebar's workspace switcher listens for this to reload the names. */
export const WORKSPACES_CHANGED_EVENT = 'gopaylocal:workspaces-changed'

/** Better Auth answers { data, error }; turn an error into a thrown Error. */
async function call<T>(request: Promise<{ data: T | null; error: { message?: string } | null }>, fallback: string): Promise<T | null> {
  const res = await request
  if (res.error) throw new Error(res.error.message || fallback)
  return res.data
}

const displayName = (m: TeamMember) => m.name || m.email

type Pending =
  | { kind: 'role'; member: TeamMember; role: WorkspaceRole }
  | { kind: 'remove'; member: TeamMember }

/**
 * The actions an owner has on one row of the member list. Shown only to an
 * owner (team.changeRole and team.removeMember are owner-only). On their own
 * row an owner can only step down, and only while another owner remains.
 */
export function MemberActions({
  teamId,
  member,
  isSelf,
  ownerCount,
  onEditAccess,
}: {
  teamId: string
  member: TeamMember
  isSelf: boolean
  ownerCount: number
  /** Opens the row's product-access editor (members only). */
  onEditAccess?: () => void
}) {
  const queryClient = useQueryClient()
  const [pending, setPending] = useState<Pending | null>(null)
  const role = resolveRole(member.role) ?? 'member'

  const done = () => {
    queryClient.invalidateQueries({ queryKey: ['org-members', teamId] })
    queryClient.invalidateQueries({ queryKey: ['billing-usage', teamId] })
  }

  const changeRole = useMutation({
    mutationFn: (next: WorkspaceRole) =>
      call(organization.updateMemberRole({ memberId: member.id, role: next, organizationId: teamId }), "Couldn't change the role."),
    onSuccess: (_data, next) => {
      done()
      toast.success(isSelf ? `You're ${next === 'admin' ? 'an admin' : 'a member'} now` : `${displayName(member)} is ${next === 'owner' ? 'an owner' : next === 'admin' ? 'an admin' : 'a member'} now`)
      setPending(null)
    },
  })

  const remove = useMutation({
    mutationFn: () => call(organization.removeMember({ memberIdOrEmail: member.id, organizationId: teamId }), "Couldn't remove them."),
    onSuccess: () => {
      done()
      toast.success(`${displayName(member)} was removed`)
      setPending(null)
    },
  })

  const otherRoles = (['admin', 'member'] as const).filter((r) => r !== role)
  const items: MenuItem[] = isSelf
    ? ownerCount > 1 && role === 'owner'
      ? otherRoles.map((r) => ({ label: `Step down to ${r}`, onSelect: () => setPending({ kind: 'role', member, role: r }) }))
      : []
    : [
        ...(onEditAccess ? [{ label: 'Product access', onSelect: onEditAccess }, { kind: 'separator' as const }] : []),
        ...otherRoles.map((r) => ({ label: `Make ${r}`, onSelect: () => setPending({ kind: 'role', member, role: r }) })),
        ...(role !== 'owner' ? [{ label: 'Make owner…', onSelect: () => setPending({ kind: 'role', member, role: 'owner' as const }) }] : []),
        { kind: 'separator' as const },
        { label: 'Remove from workspace…', onSelect: () => setPending({ kind: 'remove', member }), danger: true },
      ]

  if (items.length === 0) return null

  const busy = changeRole.isPending || remove.isPending
  const error = changeRole.error ?? remove.error
  const close = () => {
    if (busy) return
    setPending(null)
    changeRole.reset()
    remove.reset()
  }

  return (
    <>
      <Menu label="Manage" aria-label={`Manage ${displayName(member)}`} items={items} />
      <Dialog open={pending !== null} onOpenChange={(open) => !open && close()}>
        {pending?.kind === 'role' && (
          <>
            <DialogHeader>
              <DialogTitle>
                {isSelf ? `Step down to ${pending.role}?` : pending.role === 'owner' ? `Make ${displayName(member)} an owner?` : `Make ${displayName(member)} ${pending.role === 'admin' ? 'an admin' : 'a member'}?`}
              </DialogTitle>
              <DialogDescription>{roleChangeText(pending.role, isSelf)}</DialogDescription>
            </DialogHeader>
            {error && <ErrorText>{error.message}</ErrorText>}
            <DialogFooter>
              <button type="button" onClick={close} className={btnSecondary}>
                Cancel
              </button>
              <button type="button" onClick={() => changeRole.mutate(pending.role)} disabled={busy} className={btnPrimary}>
                {changeRole.isPending ? 'Saving…' : isSelf ? 'Step down' : `Make ${pending.role}`}
              </button>
            </DialogFooter>
          </>
        )}
        {pending?.kind === 'remove' && (
          <>
            <DialogHeader>
              <DialogTitle>Remove {displayName(member)}?</DialogTitle>
              <DialogDescription>
                They lose access to this workspace straight away, along with the product access you gave them. API keys they
                created keep working; revoke them under API keys if you need to. You can invite them again later.
              </DialogDescription>
            </DialogHeader>
            {error && <ErrorText>{error.message}</ErrorText>}
            <DialogFooter>
              <button type="button" onClick={close} className={btnSecondary}>
                Cancel
              </button>
              <button type="button" onClick={() => remove.mutate()} disabled={busy} className={btnPrimary}>
                {remove.isPending ? 'Removing…' : 'Remove'}
              </button>
            </DialogFooter>
          </>
        )}
      </Dialog>
    </>
  )
}

function roleChangeText(role: WorkspaceRole, isSelf: boolean): string {
  const back = isSelf ? ' Another owner can make you an owner again.' : ''
  if (role === 'owner') {
    return 'Owners can do everything: invite and remove people, change roles, manage billing, rename and delete the workspace. You stay an owner too. To hand the workspace over, step down or leave once they are an owner.'
  }
  if (role === 'admin') {
    return `Admins can do everything with products, campaigns, A/B tests, parity groups, integrations and API keys, but can't manage the team or billing, or rename or delete the workspace.${back}`
  }
  return `Members work on campaigns for the products they are given${isSelf ? '' : ' (every product unless you limit it under Product access)'}. They can't add products, connect integrations or create API keys.${back}`
}

/** Cancel a pending invitation (team.cancelInvitation, owner only). Its link stops working. */
export function CancelInvitationButton({ teamId, invitationId, email }: { teamId: string; invitationId: string; email: string }) {
  const queryClient = useQueryClient()
  const cancel = useMutation({
    mutationFn: () => call(organization.cancelInvitation({ invitationId }), "Couldn't cancel the invitation."),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['org-invitations', teamId] })
      queryClient.invalidateQueries({ queryKey: ['billing-usage', teamId] })
      toast.success(`Invitation for ${email} cancelled`)
    },
    onError: (err) => toast.error(err.message),
  })
  return (
    <button
      type="button"
      onClick={() => cancel.mutate()}
      disabled={cancel.isPending}
      aria-label={`Cancel the invitation for ${email}`}
      className="border border-border px-2.5 py-1 text-[13px] font-medium text-text-primary transition-colors hover:bg-surface disabled:opacity-50"
    >
      {cancel.isPending ? 'Cancelling…' : 'Cancel'}
    </button>
  )
}

/** The workspaces the signed-in person belongs to (Better Auth's organization list). */
export function useWorkspaces() {
  return useQuery({
    queryKey: ['workspaces'],
    queryFn: async () => {
      const data = await call(organization.list(), "Couldn't load your workspaces.")
      return (Array.isArray(data) ? data : []) as Array<{ id: string; name: string }>
    },
  })
}

/** Rename the workspace (workspace.rename, owner only). The API applies the naming rule. */
export function WorkspaceNameCard({ teamId }: { teamId: string }) {
  const queryClient = useQueryClient()
  const { data: workspaces } = useWorkspaces()
  const current = workspaces?.find((w) => w.id === teamId)?.name ?? ''
  const [draft, setDraft] = useState<string | null>(null)
  const name = draft ?? current

  const rename = useMutation({
    mutationFn: () => call(organization.update({ data: { name: name.trim() }, organizationId: teamId }), "Couldn't rename the workspace."),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workspaces'] })
      window.dispatchEvent(new Event(WORKSPACES_CHANGED_EVENT))
      setDraft(null)
      toast.success('Workspace renamed')
    },
  })

  const changed = name.trim() !== '' && name.trim() !== current

  return (
    <div className="border border-border bg-panel">
      <div className="border-b border-border px-6 py-5">
        <h2 className="font-display text-lg font-semibold text-text-primary">Workspace</h2>
        <p className="mt-1 text-[13px] text-text-secondary">Its name is shown to everyone in it and in invitation emails.</p>
      </div>
      <form
        className="px-6 py-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (changed) rename.mutate()
        }}
      >
        <label htmlFor="workspace-name" className="block text-sm font-medium text-text-primary">
          Workspace name
        </label>
        <div className="mt-1 flex flex-wrap gap-2">
          <input
            id="workspace-name"
            value={name}
            maxLength={60}
            onChange={(e) => {
              setDraft(e.target.value)
              if (rename.error) rename.reset()
            }}
            aria-invalid={rename.error ? true : undefined}
            className="min-w-0 flex-1 border border-control bg-bg px-3 py-2 text-sm text-text-primary focus:border-brand focus:outline-none sm:max-w-sm"
          />
          <button type="submit" disabled={!changed || rename.isPending} className={btnPrimary}>
            {rename.isPending ? 'Saving…' : 'Save'}
          </button>
        </div>
        {rename.error && <ErrorText className="mt-2">{rename.error.message}</ErrorText>}
      </form>
    </div>
  )
}

/**
 * Leave the workspace (team.leave: every role). The last owner can't: they hand
 * it over first, or delete it. After leaving, the dashboard opens another of
 * their workspaces, or onboarding when there is none.
 */
export function LeaveWorkspaceCard({ teamId, isOwner, ownerCount }: { teamId: string; isOwner: boolean; ownerCount: number }) {
  const [open, setOpen] = useState(false)
  const lastOwner = isOwner && ownerCount <= 1
  const leave = useMutation({
    mutationFn: () => call(organization.leave({ organizationId: teamId }), "Couldn't leave the workspace."),
    onSuccess: () => {
      toast.success('You left the workspace')
      // A full load so the root route picks the next workspace (or onboarding).
      window.location.href = '/'
    },
  })

  return (
    <div className="border border-border bg-panel">
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-5">
        <div className="max-w-xl">
          <h2 className="font-display text-lg font-semibold text-text-primary">Leave workspace</h2>
          <p className="mt-1 text-[13px] text-text-secondary">
            {lastOwner
              ? 'You are its only owner. Make someone else an owner first, or delete the workspace below.'
              : 'You lose access to it. An owner can invite you again.'}
          </p>
        </div>
        <button type="button" onClick={() => setOpen(true)} disabled={lastOwner} className={btnSecondary}>
          Leave workspace
        </button>
      </div>
      <Dialog
        open={open}
        onOpenChange={(o) => {
          if (leave.isPending) return
          setOpen(o)
          if (!o) leave.reset()
        }}
      >
        <DialogHeader>
          <DialogTitle>Leave this workspace?</DialogTitle>
          <DialogDescription>You lose access to its products, campaigns and analytics. An owner can invite you again.</DialogDescription>
        </DialogHeader>
        {leave.error && <ErrorText>{leave.error.message}</ErrorText>}
        <DialogFooter>
          <button type="button" onClick={() => setOpen(false)} className={btnSecondary}>
            Cancel
          </button>
          <button type="button" onClick={() => leave.mutate()} disabled={leave.isPending} className={btnPrimary}>
            {leave.isPending ? 'Leaving…' : 'Leave'}
          </button>
        </DialogFooter>
      </Dialog>
    </div>
  )
}

