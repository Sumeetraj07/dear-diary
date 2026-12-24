import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, LogIn, User, X } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { GoogleSignInButton } from '../../components/Auth/GoogleSignInButton'

export function LoginPage() {
  const { user, savedAccounts, login, switchAccount, forgetAccount } = useAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const [params] = useSearchParams()
  const isAddingAccount = params.get('addAccount') === '1'
  const from = (location.state as { from?: string } | null)?.from || '/dashboard'

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      const nextUser = await login(email.trim(), password)
      showToast(`Welcome back, @${nextUser.username}!`, 'success')
      navigate(from, { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.')
    } finally {
      setSubmitting(false)
    }
  }

  const switchCandidates = savedAccounts.filter((a) => a.id !== user?.id)

  return (
    <div className="dd-shell py-10 sm:py-16 flex items-center justify-center">
      <div className="animate-dd-paper w-full max-w-md space-y-4">
        <div className="text-center mb-4">
          <div className="dd-blue-pill mb-3">
            <h1 className="font-hand text-4xl sm:text-5xl font-bold leading-none px-2">
              {isAddingAccount ? 'Add Account' : 'Welcome Back'}
            </h1>
          </div>
          <p className="font-hand text-2xl text-[#9A2B00]">Prima che diventi un ricordo.</p>
          {isAddingAccount && user && (
            <p className="mt-2 text-xs font-semibold text-[#1F2937] bg-[#FFFDF4] border border-[#0B2559]/30 rounded-full inline-flex items-center gap-1.5 px-3 py-1">
              <span>@{user.username} stays saved on this device</span>
            </p>
          )}
        </div>

        {switchCandidates.length > 0 && (
          <div className="dd-paper-card p-4 space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wide text-[#4B5563]">
              Saved accounts on this device
            </p>
            <div className="space-y-1.5">
              {switchCandidates.map((acc) => (
                <div key={acc.id} className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => switchAccount(acc.id)}
                    className="flex-1 flex items-center gap-2.5 rounded-lg border-2 border-[#0B2559]/30 bg-white hover:bg-[#E0F2FE] px-3 py-2 text-left min-w-0 cursor-pointer"
                  >
                    {acc.avatar_url ? (
                      <img
                        src={acc.avatar_url}
                        alt={`@${acc.username}`}
                        className="w-8 h-8 rounded-full object-cover border border-[#0B2559]/40 shrink-0"
                      />
                    ) : (
                      <User className="w-5 h-5 text-[#227DFF] shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#111827] truncate">@{acc.username}</p>
                      <p className="text-[11px] text-[#4B5563] truncate">{acc.display_name}</p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => forgetAccount(acc.id)}
                    aria-label={`Remove @${acc.username}`}
                    className="p-2 rounded-lg border border-[#0B2559]/20 text-[#6B7280] hover:text-[#991B1B] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="dd-paper-card p-6 sm:p-8 space-y-4">
          <div>
            <label htmlFor="login-email" className="block text-sm font-bold text-[#111827] mb-1">
              Email address
            </label>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="dd-input"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="login-password" className="text-sm font-bold text-[#111827]">
                Password
              </label>
              <Link
                to="/forgot-password"
                className="text-xs font-bold text-[#227DFF] hover:underline"
              >
                Forgot password?
              </Link>
            </div>
            <input
              id="login-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="dd-input"
            />
          </div>

          {error && (
            <p className="text-sm font-bold text-[#991B1B] bg-[#FEE2E2] border border-[#991B1B] rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <button type="submit" disabled={submitting} className="dd-btn-primary w-full py-3">
            <LogIn className="w-4 h-4" />
            {submitting ? 'Signing in...' : isAddingAccount ? 'Sign in & add account' : 'Log in'}
          </button>

          <GoogleSignInButton
            mode="signin"
            onSuccess={() => navigate(from, { replace: true })}
          />

          <p className="text-center text-sm text-[#374151] pt-2">
            New to Dear Diary?{' '}
            <Link
              to={isAddingAccount ? '/register?addAccount=1' : '/register'}
              className="font-bold text-[#227DFF] hover:underline"
            >
              Create an account
            </Link>
          </p>

          {isAddingAccount && user && (
            <div className="text-center pt-1">
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-1 text-xs font-bold text-[#4B5563] hover:text-[#111827]"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back to @{user.username}
              </Link>
            </div>
          )}
        </form>
      </div>
    </div>
  )
}
