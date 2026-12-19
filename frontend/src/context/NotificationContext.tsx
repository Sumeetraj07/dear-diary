import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { api } from '../services/api'
import { getApiBase } from '../services/api/client'
import { AUTH_MODE, supabase } from '../services/auth/supabase'
import type { NotificationItem } from '../types'
import { useAuth } from './AuthContext'
import { useToast } from './ToastContext'

interface NotificationContextValue {
  items: NotificationItem[]
  unreadCount: number
  loading: boolean
  refresh: () => Promise<void>
  markRead: (id: string) => Promise<void>
  markAllRead: () => Promise<void>
}

const NotificationContext = createContext<NotificationContextValue | null>(null)

export function NotificationProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()
  const { showToast } = useToast()
  const [items, setItems] = useState<NotificationItem[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [loading, setLoading] = useState(false)
  const eventSourceRef = useRef<EventSource | null>(null)

  const refresh = useCallback(async () => {
    if (!user) {
      setItems([])
      setUnreadCount(0)
      return
    }
    setLoading(true)
    try {
      const res = await api.listNotifications(false)
      setItems(res.items)
      setUnreadCount(res.unread_count)
    } catch {
      // ignore transient errors
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => {
    if (!user) {
      setItems([])
      setUnreadCount(0)
      eventSourceRef.current?.close()
      eventSourceRef.current = null
      return
    }

    void refresh()

    // Supabase Realtime subscription when configured in Supabase mode
    if (AUTH_MODE === 'supabase' && supabase) {
      const sb = supabase
      const channel = sb
        .channel(`notifications:${user.id}`)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'notifications',
            filter: `recipient_id=eq.${user.id}`,
          },
          (payload) => {
            const title = (payload.new as { title?: string })?.title
            if (title) showToast(title, 'info')
            void refresh()
          },
        )
        .subscribe()
      return () => {
        void sb.removeChannel(channel)
      }
    }

    // Real-time SSE stream in local development mode
    let active = true
    let retryTimer: number | undefined

    const connectSSE = async () => {
      try {
        const { token } = await api.getStreamToken()
        if (!active) return
        const es = new EventSource(`${getApiBase()}/notifications/stream?token=${encodeURIComponent(token)}`)
        eventSourceRef.current = es
        es.addEventListener('notification', (ev) => {
          try {
            const data = JSON.parse((ev as MessageEvent).data)
            if (data?.title) showToast(data.title, 'info')
          } catch {
            // ignore parse error
          }
          void refresh()
        })
        es.onerror = () => {
          es.close()
          if (active) {
            retryTimer = window.setTimeout(() => void connectSSE(), 8000)
          }
        }
      } catch {
        if (active) {
          retryTimer = window.setTimeout(() => void connectSSE(), 12000)
        }
      }
    }

    void connectSSE()

    return () => {
      active = false
      if (retryTimer) window.clearTimeout(retryTimer)
      eventSourceRef.current?.close()
      eventSourceRef.current = null
    }
  }, [user, refresh, showToast])

  const markRead = useCallback(async (id: string) => {
    try {
      await api.markNotificationRead(id)
      setItems((prev) =>
        prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)),
      )
      setUnreadCount((prev) => Math.max(0, prev - 1))
    } catch {
      // ignore
    }
  }, [])

  const markAllRead = useCallback(async () => {
    try {
      await api.markAllNotificationsRead()
      setItems((prev) => prev.map((n) => ({ ...n, is_read: true })))
      setUnreadCount(0)
    } catch {
      // ignore
    }
  }, [])

  return (
    <NotificationContext.Provider
      value={{ items, unreadCount, loading, refresh, markRead, markAllRead }}
    >
      {children}
    </NotificationContext.Provider>
  )
}

export function useNotifications() {
  const ctx = useContext(NotificationContext)
  if (!ctx) throw new Error('useNotifications must be used within NotificationProvider')
  return ctx
}
