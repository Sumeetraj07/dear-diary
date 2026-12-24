import { useEffect, useRef, useState, type FormEvent } from 'react'
import { CheckCircle2, Loader2, XCircle } from 'lucide-react'
import { api } from '../../services/api'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { useDebounce } from '../../hooks/useDebounce'
import { validateUsernameLocal } from '../../utils/validation'

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (cfg: {
            client_id: string
            callback: (res: { credential?: string }) => void
            auto_select?: boolean
          }) => void
          renderButton: (
            el: HTMLElement,
            opts: {
              theme?: 'outline' | 'filled_blue' | 'filled_black'
              size?: 'large' | 'medium' | 'small'
              shape?: 'rectangular' | 'pill'
              text?: 'continue_with' | 'signin_with' | 'signup_with'
              width?: number
            },
          ) => void
        }
      }
    }
  }
}

let gsiScriptPromise: Promise<void> | null = null

function loadGoogleGsi(): Promise<void> {
  if (typeof window !== 'undefined' && window.google?.accounts?.id) {
    return Promise.resolve()
  }
  if (gsiScriptPromise) return gsiScriptPromise
  gsiScriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[src="https://accounts.google.com/gsi/client"]')
    if (existing) {
      existing.addEventListener('load', () => resolve())
      existing.addEventListener('error', () => reject(new Error('Failed to load Google Sign-In.')))
      return
    }
    const s = document.createElement('script')
    s.src = 'https://accounts.google.com/gsi/client'
    s.async = true
    s.defer = true
    s.onload = () => resolve()
    s.onerror = () => reject(new Error('Failed to load Google Sign-In.'))
    document.head.appendChild(s)
  })
  return gsiScriptPromise
}

interface GoogleSignInButtonProps {
  mode: 'signin' | 'signup'
  inviteToken?: string
  onSuccess: () => void
}

export function GoogleSignInButton({ mode, inviteToken, onSuccess }: GoogleSignInButtonProps) {
  const { applyAuthSession } = useAuth()
  const { showToast } = useToast()
  const btnHostRef = useRef<HTMLDivElement>(null)

  const [clientId, setClientId] = useState<string | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // First-time Google users pick a unique @username once before creating their profile
  const [pendingCred, setPendingCred] = useState<{
    credential: string
    email: string
    suggestedName: string
  } | null>(null)
  const [newUsername, setNewUsername] = useState('')
  const [newDisplayName, setNewDisplayName] = useState('')
  const debouncedU = useDebounce(newUsername, 280)
  const [uStatus, setUStatus] = useState<{
    checking: boolean
    available: boolean | null
    reason?: string | null
  }>({ checking: false, available: null })

  useEffect(() => {
    let active = true
    api
      .authConfig()
      .then((cfg) => {
        if (active) setClientId(cfg.google_client_id || null)
      })
      .catch(() => {
        if (active) setClientId(null)
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!clientId || pendingCred || !btnHostRef.current) return
    let cancelled = false
    loadGoogleGsi()
      .then(() => {
        if (cancelled || !btnHostRef.current || !window.google?.accounts?.id) return
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: (resp) => {
            if (!resp.credential) return
            void handleGoogleCredential(resp.credential)
          },
        })
        btnHostRef.current.innerHTML = ''
        const hostWidth = Math.min(360, Math.max(240, btnHostRef.current.clientWidth || 300))
        window.google.accounts.id.renderButton(btnHostRef.current, {
          theme: 'outline',
          size: 'large',
          shape: 'pill',
          text: mode === 'signup' ? 'signup_with' : 'continue_with',
          width: hostWidth,
        })
      })
      .catch(() => {
        if (!cancelled) setError('Could not load Google Sign-In button.')
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId, pendingCred, mode])

  useEffect(() => {
    if (!pendingCred) return
    const clean = debouncedU.trim().replace(/^@+/, '').toLowerCase()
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
  }, [debouncedU, pendingCred])

  const handleGoogleCredential = async (credential: string) => {
    setBusy(true)
    setError(null)
    try {
      const res = await api.googleAuth({ credential, invite_token: inviteToken })
      if (res.status === 'needs_username') {
        setPendingCred({
          credential,
          email: res.email,
          suggestedName: res.suggested_name,
        })
        setNewUsername(res.suggested_username)
        setNewDisplayName(res.suggested_name)
        return
      }
      applyAuthSession(res)
      showToast(`Signed in as @${res.user.username}!`, 'success')
      onSuccess()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In failed.')
    } finally {
      setBusy(false)
    }
  }

  const finishGoogleSignup = async (e: FormEvent) => {
    e.preventDefault()
    if (!pendingCred) return
    const cleanUser = newUsername.trim().replace(/^@+/, '').toLowerCase()
    const localErr = validateUsernameLocal(cleanUser)
    if (localErr) {
      setError(localErr)
      return
    }
    if (uStatus.available === false) {
      setError(uStatus.reason || 'Choose an available username.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const res = await api.googleAuth({
        credential: pendingCred.credential,
        username: cleanUser,
        display_name: newDisplayName.trim() || pendingCred.suggestedName,
        invite_token: inviteToken,
      })
      if (res.status === 'ok') {
        applyAuthSession(res)
        showToast(`Welcome to Dear Diary, @${res.user.username}!`, 'success')
        onSuccess()
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not finish Google sign-up.')
    } finally {
      setBusy(false)
    }
  }

  // Still loading config
  if (clientId === undefined) return null

  // Graceful note until GOOGLE_CLIENT_ID is added
  if (clientId === null) {
    return (
      <div className="space-y-2.5">
        <div className="flex items-center gap-3 text-[11px] font-bold uppercase tracking-wide text-[#6B7280]">
          <span className="flex-1 h-px bg-[#0B2559]/15" />
          <span>or</span>
          <span className="flex-1 h-px bg-[#0B2559]/15" />
        </div>
        <p className="text-[11px] text-center font-semibold text-[#92400E] bg-[#FEF3C7] border border-[#D97706]/40 rounded-lg px-3 py-2">
          Google Sign-In is ready — add <code>GOOGLE_CLIENT_ID</code> to enable the button.
        </p>
      </div>
    )
  }

  if (pendingCred) {
    return (
      <form
        onSubmit={(e) => void finishGoogleSignup(e)}
        className="rounded-xl bg-[#E0F2FE] border-2 border-[#0B2559] p-4 space-y-3"
      >
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-[#1562D8]">
            One last step · Google account verified
          </p>
          <p className="text-xs text-[#374151] mt-0.5 truncate">{pendingCred.email}</p>
        </div>

        <div>
          <label htmlFor="g-display-name" className="block text-xs font-bold text-[#111827] mb-1">
            Display name
          </label>
          <input
            id="g-display-name"
            type="text"
            required
            maxLength={80}
            value={newDisplayName}
            onChange={(e) => setNewDisplayName(e.target.value)}
            className="dd-input text-sm py-2"
          />
        </div>

        <div>
          <label htmlFor="g-username" className="block text-xs font-bold text-[#111827] mb-1">
            Pick your unique username
          </label>
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 font-bold text-[#227DFF]">
              @
            </span>
            <input
              id="g-username"
              type="text"
              required
              maxLength={24}
              value={newUsername}
              onChange={(e) =>
                setNewUsername(e.target.value.replace(/^@+/, '').replace(/\s/g, '').toLowerCase())
              }
              className="dd-input pl-8 pr-9 text-sm py-2"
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
            <p className="text-[11px] font-bold text-[#047857] mt-1">@{newUsername} is available!</p>
          )}
          {uStatus.available === false && uStatus.reason && (
            <p className="text-[11px] font-bold text-[#DC2626] mt-1">{uStatus.reason}</p>
          )}
        </div>

        {error && (
          <p className="text-xs font-bold text-[#991B1B] bg-[#FEE2E2] border border-[#991B1B] rounded-lg px-2.5 py-1.5">
            {error}
          </p>
        )}

        <div className="flex gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setPendingCred(null)
              setError(null)
            }}
            className="dd-btn-secondary text-xs py-2 px-3"
          >
            Cancel
          </button>
          <button type="submit" disabled={busy} className="dd-btn-primary text-xs py-2 flex-1">
            {busy ? 'Creating...' : 'Finish & Enter Diary'}
          </button>
        </div>
      </form>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 text-[11px] font-bold uppercase tracking-wide text-[#6B7280]">
        <span className="flex-1 h-px bg-[#0B2559]/15" />
        <span>or</span>
        <span className="flex-1 h-px bg-[#0B2559]/15" />
      </div>
      <div className="flex justify-center w-full" ref={btnHostRef} />
      {busy && (
        <p className="text-xs text-center font-semibold text-[#1562D8] flex items-center justify-center gap-1.5">
          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Verifying with Google...
        </p>
      )}
      {error && (
        <p className="text-xs font-bold text-[#991B1B] bg-[#FEE2E2] border border-[#991B1B] rounded-lg px-3 py-2 text-center">
          {error}
        </p>
      )}
    </div>
  )
}
