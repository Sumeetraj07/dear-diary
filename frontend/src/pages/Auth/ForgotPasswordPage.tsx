import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { KeyRound } from 'lucide-react'
import { api } from '../../services/api'

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState<{ message: string; devLink?: string | null } | null>(null)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      const res = await api.forgotPassword(email.trim())
      setResult({ message: res.message, devLink: res.dev_reset_link })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.')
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
              Recover Password
            </h1>
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="dd-paper-card p-6 sm:p-8 space-y-4">
          <p className="text-sm text-[#374151] leading-relaxed">
            Enter your account email and we will prepare a single-use password reset link.
          </p>

          <div>
            <label htmlFor="fp-email" className="block text-sm font-bold text-[#111827] mb-1">
              Email address
            </label>
            <input
              id="fp-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="dd-input"
            />
          </div>

          {error && (
            <p className="text-sm font-bold text-[#991B1B] bg-[#FEE2E2] border border-[#991B1B] rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          {result && (
            <div className="rounded-lg bg-[#B8FFF7] border-2 border-[#0B2559] p-3.5 text-sm text-[#111827] space-y-2">
              <p className="font-semibold">{result.message}</p>
              {result.devLink && (
                <div className="pt-2 border-t border-[#0B2559]/20">
                  <p className="text-xs font-bold text-[#0B2559] mb-1">
                    Development mode reset link:
                  </p>
                  <Link
                    to={new URL(result.devLink).pathname + new URL(result.devLink).search}
                    className="text-xs font-bold text-[#1562D8] underline break-all"
                  >
                    Open password reset page →
                  </Link>
                </div>
              )}
            </div>
          )}

          <button type="submit" disabled={submitting} className="dd-btn-primary w-full py-3">
            <KeyRound className="w-4 h-4" />
            {submitting ? 'Preparing link...' : 'Send reset link'}
          </button>

          <p className="text-center text-sm text-[#374151] pt-1">
            <Link to="/login" className="font-bold text-[#227DFF] hover:underline">
              ← Back to login
            </Link>
          </p>
        </form>
      </div>
    </div>
  )
}
