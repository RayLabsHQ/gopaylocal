import { useEffect, useRef, useState } from 'react'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api } from '~/lib/api'
import { getActiveTeamId, useSession } from '~/lib/auth'
import { btnSecondary } from '~/components/integrations/parts'
import { ErrorText } from '~/components/ui/status'

// Where Webflow sends the browser back after someone authorizes GoPayLocal's
// Webflow app (the app's redirect URI). It posts the code and state to the API
// with this session; the API checks the state was signed for this workspace
// and person, then trades the code for a token.

type WebflowCallbackSearch = { code?: string; state?: string; error?: string }

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 && value.length <= 1024 ? value : undefined
}

export const Route = createFileRoute('/dashboard/integrations/webflow')({
  validateSearch: (search: Record<string, unknown>): WebflowCallbackSearch => ({
    code: text(search.code),
    state: text(search.state),
    error: text(search.error),
  }),
  component: WebflowCallbackPage,
})

function WebflowCallbackPage() {
  const { code, state, error } = Route.useSearch()
  const { data: session } = useSession()
  const teamId = getActiveTeamId(session)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [problem, setProblem] = useState<string | null>(
    error
      ? "Webflow didn't give GoPayLocal access, so nothing was connected."
      : !code || !state
        ? 'This page is where Webflow sends you back after connecting. Start from Integrations.'
        : null,
  )
  // The code works once; React may run effects twice in development.
  const sent = useRef(false)

  useEffect(() => {
    if (problem || !code || !state || !teamId || sent.current) return
    sent.current = true
    api.webflow
      .connect(teamId, code, state)
      .then(() => {
        queryClient.invalidateQueries({ queryKey: ['webflow', teamId] })
        toast.success('Webflow is connected. Choose a site to add the banner to.')
        navigate({ to: '/dashboard/integrations', hash: 'webflow', replace: true })
      })
      .catch((err: unknown) => setProblem(err instanceof Error && err.message ? err.message : "Couldn't connect Webflow."))
  }, [code, state, teamId, problem, navigate, queryClient])

  return (
    <div className="flex max-w-[640px] flex-col gap-4">
      <h1 className="font-display text-[28px] font-semibold tracking-tight text-text-primary">Connecting Webflow</h1>
      {problem ? (
        <>
          <ErrorText>{problem}</ErrorText>
          <div>
            <Link to="/dashboard/integrations" hash="webflow" className={btnSecondary}>
              Back to Integrations
            </Link>
          </div>
        </>
      ) : (
        <p className="text-sm text-text-secondary" role="status">
          One moment…
        </p>
      )}
    </div>
  )
}
