import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { api } from '../services/api'
import { getStoredToken, setStoredToken } from '../services/api/client'
import type { UserMe } from '../types'

interface AuthContextValue {
  user: UserMe | null
  loading: boolean
  refreshUser: () => Promise<void>
  login: (email: string, password: string) => Promise<UserMe>
  register: (payload: {
    email: string
    password: string
    username: string
    display_name: string
    invite_token?: string
  }) => Promise<UserMe>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserMe | null>(null)
  const [loading, setLoading] = useState(true)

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
    } catch {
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
      return res.user
    },
    [],
  )

  const logout = useCallback(async () => {
    try {
      await api.logout()
    } catch {
      // ignore network error on logout
    }
    setStoredToken(null)
    setUser(null)
  }, [])

  return (
    <AuthContext.Provider value={{ user, loading, refreshUser, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
