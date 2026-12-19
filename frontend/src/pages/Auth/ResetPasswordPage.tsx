import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ShieldCheck } from 'lucide-react'
import { api } from '../../services/api'
import { useToast } from '../../context/ToastContext'

export function ResetPasswordPage() {
  const [params] = useSearchParams()
  const token = params.get('token') || ''
  const navigate = useNavigate()
  const { showToast } = useToast()

  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!token) {
      setError('Reset token is missing from the link.')
      return
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.')
      return
    }
    if (password !== confirm) {
      setError('Passwords do not match.')
      return
    }
    setError(null)
    setSubmitting(true)
    try {
      const res = await api.resetPassword(token, password)
      showToast(res.message, 'success')
      navigate('/login')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset password.')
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
              New Password
            </h1>
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="dd-paper-card p-6 sm:p-8 space-y-4">
          <div>
            <label htmlFor="rp-pass" className="block text-sm font-bold text-[#111827] mb-1">
              New password
            </label>
            <input
              id="rp-pass"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="dd-input"
            />
          </div>

          <div>
            <label htmlFor="rp-confirm" className="block text-sm font-bold text-[#111827] mb-1">
              Confirm new password
            </label>
            <input
              id="rp-confirm"
              type="password"
              required
              minLength={8}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className="dd-input"
            />
          </div>

          {error && (
            <p className="text-sm font-bold text-[#991B1B] bg-[#FEE2E2] border border-[#991B1B] rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <button type="submit" disabled={submitting} className="dd-btn-primary w-full py-3">
            <ShieldCheck className="w-4 h-4" />
            {submitting ? 'Updating password...' : 'Update password'}
          </button>

          <p className="text-center text-sm text-[#374151]">
            <Link to="/login" className="font-bold text-[#227DFF] hover:underline">
              Back to login
            </Link>
          </p>
        </form>
      </div>
    </div>
  )
}
