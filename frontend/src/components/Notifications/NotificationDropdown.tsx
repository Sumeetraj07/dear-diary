import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Bell, BookOpen, CheckCheck, Images, StickyNote, UserPlus } from 'lucide-react'
import { useNotifications } from '../../context/NotificationContext'
import type { NotificationItem } from '../../types'
import { formatRelativeTime } from '../../utils/dates'

export function resolveNotificationLink(n: NotificationItem): string {
  switch (n.notification_type) {
    case 'friend_request':
      return '/friends'
    case 'friend_accepted':
    case 'invite_accepted':
      return n.sender_username ? `/u/${n.sender_username}` : '/friends'
    case 'story_shared':
      return n.related_content_id ? `/stories/${n.related_content_id}` : '/shared'
    case 'page_shared':
      return n.related_content_id ? `/pages/${n.related_content_id}` : '/shared'
    case 'opinion_shared':
    case 'weekly_thought_shared':
      return '/shared'
    case 'opinion_tagged':
    case 'weekly_thought_tagged':
      return '/opinions/feed'
    default:
      return '/notifications'
  }
}

function notifIcon(type: NotificationItem['notification_type']) {
  switch (type) {
    case 'friend_request':
    case 'friend_accepted':
    case 'invite_accepted':
      return UserPlus
    case 'story_shared':
      return BookOpen
    case 'page_shared':
      return Images
    default:
      return StickyNote
  }
}

export function NotificationDropdown() {
  const { items, unreadCount, markRead, markAllRead } = useNotifications()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onOutside)
    return () => document.removeEventListener('mousedown', onOutside)
  }, [])

  const openItem = async (n: NotificationItem) => {
    if (!n.is_read) {
      await markRead(n.id)
    }
    setOpen(false)
    navigate(resolveNotificationLink(n))
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Notifications (${unreadCount} unread)`}
        className="relative inline-flex items-center justify-center w-10 h-10 rounded-lg border-2 border-[#0B2559] bg-[#FFFDF4] hover:bg-[#B8FFF7] transition-colors cursor-pointer"
      >
        <Bell className="w-5 h-5 text-[#111827]" />
        {unreadCount > 0 && (
          <span className="absolute -top-2 -right-2 min-w-[20px] h-5 px-1 rounded-full bg-[#DC2626] text-white text-[11px] font-extrabold border-2 border-[#0B2559] flex items-center justify-center">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="animate-dd-paper absolute right-0 mt-2 w-80 sm:w-96 max-w-[calc(100vw-2rem)] rounded-xl border-2 border-[#0B2559] bg-[#FFFDF4] shadow-[7px_7px_0px_rgba(11,37,89,0.28)] z-50 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 bg-[#227DFF] text-white border-b-2 border-[#0B2559]">
            <h3 className="font-hand text-2xl font-bold text-[#F7FE53] leading-none">
              Notifications
            </h3>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void markAllRead()}
                className="inline-flex items-center gap-1 text-xs font-bold text-white hover:text-[#F7FE53] cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" /> Mark all read
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-[#111827]/12">
            {items.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-[#4B5563]">
                No notifications yet. Shares and friend requests will appear here.
              </p>
            ) : (
              items.slice(0, 8).map((n) => {
                const Icon = notifIcon(n.notification_type)
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => void openItem(n)}
                    className={`w-full px-4 py-3 text-left flex items-start gap-3 hover:bg-[#B8FFF7]/40 transition-colors cursor-pointer ${
                      n.is_read ? 'bg-[#FFFDF4]' : 'bg-[#E0F2FE]/80'
                    }`}
                  >
                    <div className="w-8 h-8 rounded-full bg-[#227DFF]/15 border border-[#0B2559]/30 flex items-center justify-center shrink-0 mt-0.5">
                      <Icon className="w-4 h-4 text-[#1562D8]" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-[#111827] leading-snug">{n.title}</p>
                      {n.message && (
                        <p className="text-xs text-[#374151] mt-0.5 truncate">{n.message}</p>
                      )}
                      <p className="text-[11px] font-semibold text-[#4B5563] mt-1">
                        {formatRelativeTime(n.created_at)}
                      </p>
                    </div>
                    {!n.is_read && (
                      <span className="w-2.5 h-2.5 rounded-full bg-[#227DFF] shrink-0 mt-2" />
                    )}
                  </button>
                )
              })
            )}
          </div>

          <Link
            to="/notifications"
            onClick={() => setOpen(false)}
            className="block text-center py-2.5 text-xs font-bold text-[#1562D8] hover:bg-[#F3F4F6] border-t border-[#111827]/15"
          >
            View all notifications →
          </Link>
        </div>
      )}
    </div>
  )
}
