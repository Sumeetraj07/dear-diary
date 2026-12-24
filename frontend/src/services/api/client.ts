const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') || '/api/v1'
const TOKEN_KEY = 'dd_access_token'
const ACCOUNTS_KEY = 'dd_saved_accounts'

export interface SavedAccountSession {
  id: string
  username: string
  display_name: string
  avatar_url?: string | null
  token: string
}

export function getSavedAccounts(): SavedAccountSession[] {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (x): x is SavedAccountSession =>
        Boolean(x && typeof x.id === 'string' && typeof x.username === 'string' && typeof x.token === 'string'),
    )
  } catch {
    return []
  }
}

export function saveAccountSession(session: SavedAccountSession): SavedAccountSession[] {
  const existing = getSavedAccounts().filter((a) => a.id !== session.id)
  const next = [session, ...existing].slice(0, 8)
  try {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(next))
  } catch {
    // ignore storage errors
  }
  return next
}

export function removeAccountSession(userId: string): SavedAccountSession[] {
  const next = getSavedAccounts().filter((a) => a.id !== userId)
  try {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(next))
  } catch {
    // ignore storage errors
  }
  return next
}

export class ApiError extends Error {
  status: number
  code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token)
    } else {
      localStorage.removeItem(TOKEN_KEY)
    }
  } catch {
    // ignore storage errors
  }
}

export function getApiBase(): string {
  return API_BASE
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = getStoredToken()
  const headers = new Headers(options.headers)

  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`)
  }
  const isFormData = options.body instanceof FormData
  if (!isFormData && options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  })

  if (!res.ok) {
    let code = 'request_failed'
    let message = `Request failed (${res.status}).`
    try {
      const data = await res.json()
      if (data?.error) {
        code = data.error.code || code
        message = data.error.message || message
      } else if (typeof data?.detail === 'string') {
        message = data.detail
      }
    } catch {
      // keep default message
    }
    throw new ApiError(res.status, code, message)
  }

  if (res.status === 204) {
    return undefined as T
  }
  return res.json() as Promise<T>
}
