import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BookOpen, Images, Share2, StickyNote, Trash2 } from 'lucide-react'
import { api } from '../../services/api'
import { useToast } from '../../context/ToastContext'
import type { ShareRecord } from '../../types'
import { EmptyState, ErrorState, LoadingState } from '../../components/Common/States'
import { formatRelativeTime } from '../../utils/dates'

function linkForShare(s: ShareRecord): string {
  if (s.content_type === 'story') return `/stories/${s.content_id}`
  if (s.content_type === 'page') return `/pages/${s.content_id}`
  if (s.content_type === 'weekly_thought') return '/weekly-thought'
  return '/opinions/feed'
}

function iconForType(t: ShareRecord['content_type']) {
  if (t === 'story') return BookOpen
  if (t === 'page') return Images
  return StickyNote
}

export function SharedPage() {
  const { showToast } = useToast()
  const [tab, setTab] = useState<'received' | 'sent'>('received')
  const [received, setReceived] = useState<ShareRecord[]>([])
  const [sent, setSent] = useState<ShareRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [rx, tx] = await Promise.all([api.listSharedWithMe(), api.listMyShares()])
      setReceived(rx.items)
      setSent(tx.items)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load shared content.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const revoke = async (shareId: string, recipient?: string) => {
    try {
      await api.revokeShare(shareId)
      showToast(
        recipient ? `Revoked access for @${recipient}.` : 'Access revoked immediately.',
        'success',
      )
      await load()
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to revoke access.', 'error')
    }
  }

  return (
    <div className="dd-shell py-8 sm:py-12 max-w-5xl mx-auto space-y-8 animate-dd-fade">
      <div className="text-center">
        <div className="dd-blue-pill mb-3">
          <h1 className="font-hand text-5xl sm:text-6xl font-bold leading-none px-3">Shared</h1>
        </div>
        <p className="text-sm sm:text-base font-medium text-[#374151]">
          Private stories, photo pages, and notes shared explicitly by <strong>@username</strong>.
        </p>
      </div>

      <div className="flex justify-center gap-2">
        <button
          type="button"
          onClick={() => setTab('received')}
          className={`px-5 py-2 rounded-lg text-sm font-bold border-2 cursor-pointer ${
            tab === 'received'
              ? 'bg-[#227DFF] text-[#F7FE53] border-[#0B2559] shadow-[3px_3px_0px_#0B2559]'
              : 'bg-[#FFFDF4] text-[#111827] border-[#0B2559]/40'
          }`}
        >
          Shared With Me ({received.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('sent')}
          className={`px-5 py-2 rounded-lg text-sm font-bold border-2 cursor-pointer ${
            tab === 'sent'
              ? 'bg-[#227DFF] text-[#F7FE53] border-[#0B2559] shadow-[3px_3px_0px_#0B2559]'
              : 'bg-[#FFFDF4] text-[#111827] border-[#0B2559]/40'
          }`}
        >
          Shared By Me ({sent.length})
        </button>
      </div>

      {loading ? (
        <LoadingState label="Checking shared permissions..." />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void load()} />
      ) : tab === 'received' ? (
        received.length === 0 ? (
          <EmptyState
            title="Nothing shared with you yet"
            description="When someone shares a private story, memory page, or sticky note with your @username, it will appear right here."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {received.map((s) => {
              const Icon = iconForType(s.content_type)
              const targetLink =
                s.content_type === 'story' || s.content_type === 'page'
                  ? linkForShare(s)
                  : undefined
              return (
                <article key={s.share_id} className="dd-paper-card p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#B8FFF7] border border-[#0B2559] px-2.5 py-0.5 text-xs font-bold text-[#0B2559] capitalize">
                      <Icon className="w-3.5 h-3.5" /> {s.content_type.replace('_', ' ')}
                    </span>
                    <span className="text-xs font-semibold text-[#4B5563]">
                      {formatRelativeTime(s.shared_at)}
                    </span>
                  </div>
                  <h2 className="font-hand text-3xl font-bold text-[#111827] leading-tight">
                    {s.title}
                  </h2>
                  {s.preview && <p className="text-sm text-[#374151] line-clamp-3">{s.preview}</p>}
                  <div className="flex items-center justify-between pt-3 border-t border-[#111827]/12 text-xs">
                    <span className="font-bold text-[#1562D8]">from @{s.owner_username}</span>
                    {targetLink && (
                      <Link to={targetLink} className="dd-btn-primary text-xs py-1.5 px-3">
                        Open →
                      </Link>
                    )}
                  </div>
                </article>
              )
            })}
          </div>
        )
      ) : sent.length === 0 ? (
        <EmptyState
          title="No active outgoing shares"
          description="Use the Share button on any story, memory page, opinion, or weekly thought to grant private access to a specific @username."
        />
      ) : (
        <div className="space-y-3">
          {sent.map((s) => (
            <div
              key={s.share_id}
              className="dd-paper-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <Share2 className="w-4 h-4 text-[#227DFF]" />
                  <span className="font-bold text-sm text-[#111827]">{s.title}</span>
                  <span className="text-xs font-bold uppercase bg-[#E0F2FE] border border-[#0B2559]/25 rounded-full px-2 py-0.5 text-[#0B2559]">
                    {s.content_type.replace('_', ' ')}
                  </span>
                </div>
                <p className="text-xs text-[#374151]">
                  Shared with <strong>@{s.recipient_username}</strong> ·{' '}
                  {formatRelativeTime(s.shared_at)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void revoke(s.share_id, s.recipient_username)}
                className="dd-btn-danger text-xs py-1.5 px-3 shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" /> Revoke Access
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
