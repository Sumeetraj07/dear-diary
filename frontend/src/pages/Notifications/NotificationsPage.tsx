import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, BookOpen, CheckCheck, Images, StickyNote, UserPlus } from 'lucide-react'
import { useNotifications } from '../../context/NotificationContext'
import { resolveNotificationLink } from '../../components/Notifications/NotificationDropdown'
import type { NotificationItem } from '../../types'
import { EmptyState, LoadingState } from '../../components/Common/States'
import { formatRelativeTime } from '../../utils/dates'

function iconFor(type: NotificationItem['notification_type']) {
  if (type === 'story_shared') return BookOpen
  if (type === 'page_shared') return Images
  if (type === 'friend_request' || type === 'friend_accepted' || type === 'invite_accepted')
    return UserPlus
  return StickyNote
}

export function NotificationsPage() {
  const { items, unreadCount, loading, markRead, markAllRead } = useNotifications()
  const [unreadOnly, setUnreadOnly] = useState(false)
  const navigate = useNavigate()

  const visible = unreadOnly ? items.filter((n) => !n.is_read) : items

  const handleOpen = async (n: NotificationItem) => {
    if (!n.is_read) await markRead(n.id)
    navigate(resolveNotificationLink(n))
  }

  return (
    <div className="dd-shell py-8 sm:py-12 max-w-4xl mx-auto space-y-7 animate-dd-fade">
      <div className="text-center">
        <div className="dd-blue-pill mb-3">
          <h1 className="font-hand text-5xl sm:text-6xl font-bold leading-none px-3">
            Notifications
          </h1>
        </div>
        <p className="text-sm font-medium text-[#374151]">
          Live alerts for friend requests, shared stories, shared memory pages, and invites.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[#0B2559]/15 pb-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setUnreadOnly(false)}
            className={`px-4 py-1.5 rounded-lg text-sm font-bold border-2 cursor-pointer ${
              !unreadOnly
                ? 'bg-[#227DFF] text-[#F7FE53] border-[#0B2559]'
                : 'bg-[#FFFDF4] text-[#111827] border-[#0B2559]/40'
            }`}
          >
            All ({items.length})
          </button>
          <button
            type="button"
            onClick={() => setUnreadOnly(true)}
            className={`px-4 py-1.5 rounded-lg text-sm font-bold border-2 cursor-pointer ${
              unreadOnly
                ? 'bg-[#227DFF] text-[#F7FE53] border-[#0B2559]'
                : 'bg-[#FFFDF4] text-[#111827] border-[#0B2559]/40'
            }`}
          >
            Unread ({unreadCount})
          </button>
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={() => void markAllRead()}
            className="dd-btn-secondary text-xs py-1.5 px-3"
          >
            <CheckCheck className="w-4 h-4" /> Mark all read
          </button>
        )}
      </div>

      {loading && items.length === 0 ? (
        <LoadingState label="Checking alerts..." />
      ) : visible.length === 0 ? (
        <EmptyState
          title="All caught up!"
          description="No notifications match this filter. When a friend shares a story or sends a request, you'll see it live here."
        />
      ) : (
        <ul className="space-y-3">
          {visible.map((n) => {
            const Icon = iconFor(n.notification_type)
            return (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => void handleOpen(n)}
                  className={`w-full text-left rounded-xl border-2 border-[#0B2559] p-4 sm:p-5 flex items-start gap-4 transition-transform hover:-translate-y-0.5 cursor-pointer shadow-[4px_4px_0px_rgba(11,37,89,0.18)] ${
                    n.is_read ? 'bg-[#FFFDF4]' : 'bg-[#B8FFF7]'
                  }`}
                >
                  <div className="w-10 h-10 rounded-full bg-[#227DFF] border-2 border-[#0B2559] flex items-center justify-center shrink-0">
                    <Icon className="w-5 h-5 text-[#F7FE53]" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-sm sm:text-base text-[#111827]">{n.title}</p>
                    {n.message && <p className="text-sm text-[#374151] mt-0.5">{n.message}</p>}
                    <p className="text-xs font-semibold text-[#4B5563] mt-1.5 flex items-center gap-1.5">
                      <Bell className="w-3 h-3" /> {formatRelativeTime(n.created_at)}
                    </p>
                  </div>
                  {!n.is_read && (
                    <span className="rounded-full bg-[#227DFF] text-white text-[10px] font-bold px-2 py-0.5 shrink-0">
                      NEW
                    </span>
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
