import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Lock, UserPlus } from 'lucide-react'
import { api } from '../../services/api'
import { LoadingState } from '../../components/Common/States'

export function InvitePage() {
  const { token = '' } = useParams()
  const [loading, setLoading] = useState(true)
  const [info, setInfo] = useState<{
    valid: boolean
    inviter_username?: string | null
    inviter_display_name?: string | null
    note?: string | null
  } | null>(null)

  useEffect(() => {
    api
      .inspectInvite(token)
      .then((res) => setInfo(res))
      .catch(() => setInfo({ valid: false }))
      .finally(() => setLoading(false))
  }, [token])

  if (loading) {
    return (
      <div className="dd-shell py-16">
        <LoadingState label="Checking invitation..." />
      </div>
    )
  }

  return (
    <div className="dd-shell py-14 flex items-center justify-center">
      <div className="animate-dd-paper w-full max-w-lg text-center">
        <div className="dd-blue-pill mb-5">
          <h1 className="font-hand text-5xl font-bold leading-none px-2">You're Invited</h1>
        </div>

        <div className="dd-paper-card p-7 sm:p-9 space-y-4">
          {info?.valid ? (
            <>
              <p className="font-hand text-3xl font-bold text-[#111827]">
                @{info.inviter_username}{' '}
                <span className="font-sans text-base font-medium text-[#374151]">
                  ({info.inviter_display_name})
                </span>{' '}
                invited you to Dear Diary!
              </p>
              {info.note && (
                <blockquote className="rounded-lg bg-[#B8FFF7] border-2 border-[#0B2559] p-4 font-note text-lg text-[#111827]">
                  "{info.note}"
                </blockquote>
              )}
              <div className="flex items-center justify-center gap-2 text-xs font-semibold text-[#374151] bg-[#F3F4F6] border border-[#111827]/20 rounded-lg px-3 py-2">
                <Lock className="w-4 h-4 text-[#227DFF] shrink-0" />
                Private stories and memory pages stay hidden until you sign up and they explicitly
                share them with your new @username.
              </div>
              <div className="flex flex-col sm:flex-row justify-center gap-3 pt-2">
                <Link
                  to={`/register?invite=${encodeURIComponent(token)}`}
                  className="dd-btn-primary"
                >
                  <UserPlus className="w-4 h-4" /> Create your account
                </Link>
                <Link to="/login" className="dd-btn-secondary">
                  I already have an account
                </Link>
              </div>
            </>
          ) : (
            <>
              <h2 className="font-hand text-3xl font-bold text-[#991B1B]">
                This invitation link is no longer valid
              </h2>
              <p className="text-sm text-[#374151]">
                It may have expired or already been used. You can still create your own Dear Diary
                account anytime!
              </p>
              <Link to="/register" className="dd-btn-primary inline-flex">
                Create an account
              </Link>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
