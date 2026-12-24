import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { CheckCircle2, Loader2, UserPlus, XCircle } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { useDebounce } from '../../hooks/useDebounce'
import { api } from '../../services/api'
import { validateUsernameLocal } from '../../utils/validation'
import { GoogleSignInButton } from '../../components/Auth/GoogleSignInButton'

export function RegisterPage() {
  const { register } = useAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const inviteToken = params.get('invite') || undefined
  const isAddingAccount = params.get('addAccount') === '1'

  const [displayName, setDisplayName] = useState('')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const debouncedUsername = useDebounce(username, 300)
  const [uStatus, setUStatus] = useState<{
    checking: boolean
    available: boolean | null
    reason?: string | null
  }>({ checking: false, available: null })

  useEffect(() => {
    const clean = debouncedUsername.trim().replace(/^@+/, '').toLowerCase()
    if (!clean) {
      setUStatus({ checking: false, available: null })
      return
    }
    const localErr = validateUsernameLocal(clean)
    if (localErr) {
      setUStatus({ checking: false, available: false, reason: localErr })
      return
    }
    let active = true
    setUStatus({ checking: true, available: null })
    api
      .checkUsername(clean)
      .then((res) => {
        if (active) setUStatus({ checking: false, available: res.available, reason: res.reason })
      })
      .catch(() => {
        if (active) setUStatus({ checking: false, available: null })
      })
    return () => {
      active = false
    }
  }, [debouncedUsername])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    const cleanUser = username.trim().replace(/^@+/, '').toLowerCase()
    const localErr = validateUsernameLocal(cleanUser)
    if (localErr) {
      setError(localErr)
      return
    }
    if (uStatus.available === false) {
      setError(uStatus.reason || 'Choose an available username.')
      return
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.')
      return
    }
    setSubmitting(true)
    try {
      const user = await register({
        email: email.trim(),
        password,
        username: cleanUser,
        display_name: displayName.trim(),
        invite_token: inviteToken,
      })
      showToast(`Welcome to Dear Diary, @${user.username}!`, 'success')
      navigate('/dashboard', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="dd-shell py-12 sm:py-16 flex items-center justify-center">
      <div className="animate-dd-paper w-full max-w-md">
        <div className="text-center mb-6">
          <div className="dd-blue-pill mb-3">
            <h1 className="font-hand text-4xl sm:text-5xl font-bold leading-none px-2">
              Start Your Diary
            </h1>
          </div>
          <p className="text-sm font-medium text-[#374151]">
            Claim your unique <strong>@username</strong> — your space stays private by default.
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="dd-paper-card p-6 sm:p-8 space-y-4">
          {inviteToken && (
            <div className="rounded-lg bg-[#B8FFF7] border-2 border-[#0B2559] px-3 py-2 text-xs font-bold text-[#0B2559]">
              Joining through a friend's invite link!
            </div>
          )}

          <div>
            <label htmlFor="reg-name" className="block text-sm font-bold text-[#111827] mb-1">
              Display name
            </label>
            <input
              id="reg-name"
              type="text"
              required
              maxLength={80}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g. Elena Rossi"
              className="dd-input"
            />
          </div>

          <div>
            <label htmlFor="reg-username" className="block text-sm font-bold text-[#111827] mb-1">
              Unique username
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 font-bold text-[#227DFF]">
                @
              </span>
              <input
                id="reg-username"
                type="text"
                required
                maxLength={24}
                value={username}
                onChange={(e) =>
                  setUsername(e.target.value.replace(/^@+/, '').replace(/\s/g, '').toLowerCase())
                }
                placeholder="elena_writes"
                className="dd-input pl-8 pr-9"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2">
                {uStatus.checking && <Loader2 className="w-4 h-4 animate-spin text-[#227DFF]" />}
                {!uStatus.checking && uStatus.available === true && (
                  <CheckCircle2 className="w-4 h-4 text-[#047857]" />
                )}
                {!uStatus.checking && uStatus.available === false && (
                  <XCircle className="w-4 h-4 text-[#DC2626]" />
                )}
              </span>
            </div>
            {uStatus.available === true && (
              <p className="text-xs font-bold text-[#047857] mt-1">@{username} is available!</p>
            )}
            {uStatus.available === false && uStatus.reason && (
              <p className="text-xs font-bold text-[#DC2626] mt-1">{uStatus.reason}</p>
            )}
            <p className="text-[11px] text-[#4B5563] mt-1">
              3–24 chars: lowercase letters, numbers, underscores. Used for sharing without emails.
            </p>
          </div>

          <div>
            <label htmlFor="reg-email" className="block text-sm font-bold text-[#111827] mb-1">
              Email address
            </label>
            <input
              id="reg-email"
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
            <label htmlFor="reg-password" className="block text-sm font-bold text-[#111827] mb-1">
              Password
            </label>
            <input
              id="reg-password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
              className="dd-input"
            />
          </div>

          {error && (
            <p className="text-sm font-bold text-[#991B1B] bg-[#FEE2E2] border border-[#991B1B] rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <button type="submit" disabled={submitting} className="dd-btn-primary w-full py-3">
            <UserPlus className="w-4 h-4" />
            {submitting ? 'Creating account...' : 'Create account'}
          </button>

          <GoogleSignInButton
            mode="signup"
            inviteToken={inviteToken}
            onSuccess={() => navigate('/dashboard', { replace: true })}
          />

          <p className="text-center text-[11px] text-[#4B5563] leading-relaxed">
            By creating an account, you agree to our{' '}
            <Link to="/privacy" className="font-bold text-[#1562D8] hover:underline">
              Privacy Policy
            </Link>
            .
          </p>

          <p className="text-center text-sm text-[#374151] pt-2">
            Already have an account?{' '}
            <Link
              to={isAddingAccount ? '/login?addAccount=1' : '/login'}
              className="font-bold text-[#227DFF] hover:underline"
            >
              Log in
            </Link>
          </p>
        </form>
      </div>
    </div>
  )
}
