import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { LogIn } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'

export function LoginPage() {
  const { login } = useAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const location = useLocation()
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
      const user = await login(email.trim(), password)
      showToast(`Welcome back, @${user.username}!`, 'success')
      navigate(from, { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.')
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
              Welcome Back
            </h1>
          </div>
          <p className="font-hand text-2xl text-[#9A2B00]">Prima che diventi un ricordo.</p>
        </div>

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
            {submitting ? 'Opening your diary...' : 'Log in'}
          </button>

          <p className="text-center text-sm text-[#374151] pt-2">
            New to Dear Diary?{' '}
            <Link to="/register" className="font-bold text-[#227DFF] hover:underline">
              Create an account
            </Link>
          </p>
        </form>
      </div>
    </div>
  )
}
