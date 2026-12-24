import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { api } from '../services/api'
import {
  getSavedAccounts,
  getStoredToken,
  removeAccountSession,
  saveAccountSession,
  setStoredToken,
  type SavedAccountSession,
} from '../services/api/client'
import type { AuthResponse, UserMe } from '../types'

interface AuthContextValue {
  user: UserMe | null
  loading: boolean
  savedAccounts: SavedAccountSession[]
  refreshUser: () => Promise<void>
  login: (email: string, password: string) => Promise<UserMe>
  register: (payload: {
    email: string
    password: string
    username: string
    display_name: string
    invite_token?: string
  }) => Promise<UserMe>
  applyAuthSession: (res: AuthResponse) => UserMe
  logout: () => Promise<void>
  switchAccount: (userId: string) => void
  forgetAccount: (userId: string) => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserMe | null>(null)
  const [loading, setLoading] = useState(true)
  const [savedAccounts, setSavedAccounts] = useState<SavedAccountSession[]>(() => getSavedAccounts())

  const refreshUser = useCallback(async () => {
    const token = getStoredToken()
    if (!token) {
      setUser(null)
      setLoading(false)
      return
    }
    try {
      const me = await api.me()
      setUser(me)
      setSavedAccounts(
        saveAccountSession({
          id: me.id,
          username: me.username,
          display_name: me.display_name,
          avatar_url: me.avatar_url || null,
          token,
        }),
      )
    } catch {
      // Remove stale active token without wiping other valid saved accounts
      const stale = getSavedAccounts().find((a) => a.token === token)
      if (stale) setSavedAccounts(removeAccountSession(stale.id))
      setStoredToken(null)
      setUser(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refreshUser()
  }, [refreshUser])

  const login = useCallback(async (email: string, password: string) => {
    const res = await api.login({ email, password })
    setStoredToken(res.access_token)
    setUser(res.user)
    setSavedAccounts(
      saveAccountSession({
        id: res.user.id,
        username: res.user.username,
        display_name: res.user.display_name,
        avatar_url: res.user.avatar_url || null,
        token: res.access_token,
      }),
    )
    return res.user
  }, [])

  const register = useCallback(
    async (payload: {
      email: string
      password: string
      username: string
      display_name: string
      invite_token?: string
    }) => {
      const res = await api.register(payload)
      setStoredToken(res.access_token)
      setUser(res.user)
      setSavedAccounts(
        saveAccountSession({
          id: res.user.id,
          username: res.user.username,
          display_name: res.user.display_name,
          avatar_url: res.user.avatar_url || null,
          token: res.access_token,
        }),
      )
      return res.user
    },
    [],
  )

  const applyAuthSession = useCallback((res: AuthResponse) => {
    setStoredToken(res.access_token)
    setUser(res.user)
    setSavedAccounts(
      saveAccountSession({
        id: res.user.id,
        username: res.user.username,
        display_name: res.user.display_name,
        avatar_url: res.user.avatar_url || null,
        token: res.access_token,
      }),
    )
    return res.user
  }, [])

  const logout = useCallback(async () => {
    try {
      await api.logout()
    } catch {
      // ignore network error on logout
    }
    if (user) {
      setSavedAccounts(removeAccountSession(user.id))
    }
    setStoredToken(null)
    setUser(null)
  }, [user])

  const switchAccount = useCallback((userId: string) => {
    const target = getSavedAccounts().find((a) => a.id === userId)
    if (!target) return
    setStoredToken(target.token)
    // Hard navigate to clear any in-memory state (notes, stories, notifications) from previous account.
    window.location.assign('/dashboard')
  }, [])

  const forgetAccount = useCallback(
    (userId: string) => {
      const next = removeAccountSession(userId)
      setSavedAccounts(next)
      if (user?.id === userId) {
        setStoredToken(null)
        setUser(null)
      }
    },
    [user],
  )

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        savedAccounts,
        refreshUser,
        login,
        register,
        applyAuthSession,
        logout,
        switchAccount,
        forgetAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
