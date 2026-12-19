import { useCallback, useEffect, useState } from 'react'
import { Check, Copy, Link2, Search, Share2, Trash2, UserPlus, X } from 'lucide-react'
import { api } from '../../services/api'
import { useDebounce } from '../../hooks/useDebounce'
import { useToast } from '../../context/ToastContext'
import type { PublicProfile, ShareContentType, ShareRecord } from '../../types'
import { formatRelativeTime } from '../../utils/dates'

interface ShareModalProps {
  open: boolean
  contentType: ShareContentType
  contentId: string
  contentTitle: string
  onClose: () => void
  onChanged?: () => void
}

export function ShareModal({
  open,
  contentType,
  contentId,
  contentTitle,
  onClose,
  onChanged,
}: ShareModalProps) {
  const { showToast } = useToast()
  const [query, setQuery] = useState('')
  const debouncedQuery = useDebounce(query, 240)
  const [results, setResults] = useState<PublicProfile[]>([])
  const [searching, setSearching] = useState(false)
  const [selected, setSelected] = useState<PublicProfile | null>(null)
  const [activeShares, setActiveShares] = useState<ShareRecord[]>([])
  const [loadingShares, setLoadingShares] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [inviteUrl, setInviteUrl] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const loadShares = useCallback(async () => {
    setLoadingShares(true)
    try {
      const res = await api.listMyShares(contentType, contentId)
      setActiveShares(res.items)
    } catch {
      // ignore
    } finally {
      setLoadingShares(false)
    }
  }, [contentType, contentId])

  useEffect(() => {
    if (open) {
      setQuery('')
      setResults([])
      setSelected(null)
      setInviteUrl(null)
      setCopied(false)
      void loadShares()
    }
  }, [open, loadShares])

  useEffect(() => {
    if (!open) return
    const q = debouncedQuery.trim().replace(/^@+/, '')
    if (!q) {
      setResults([])
      return
    }
    let active = true
    setSearching(true)
    api
      .searchUsers(q)
      .then((rows) => {
        if (active) setResults(rows)
      })
      .catch(() => {
        if (active) setResults([])
      })
      .finally(() => {
        if (active) setSearching(false)
      })
    return () => {
      active = false
    }
  }, [debouncedQuery, open])

  if (!open) return null

  const confirmShare = async () => {
    if (!selected) return
    setSubmitting(true)
    try {
      await api.createShare({
        content_type: contentType,
        content_id: contentId,
        recipient_username: selected.username,
      })
      showToast(`Shared with @${selected.username}!`, 'success')
      setSelected(null)
      setQuery('')
      setResults([])
      await loadShares()
      onChanged?.()
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not share item.', 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const revoke = async (shareId: string, username?: string) => {
    try {
      await api.revokeShare(shareId)
      showToast(username ? `Revoked access for @${username}.` : 'Access revoked.', 'success')
      await loadShares()
      onChanged?.()
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to revoke access.', 'error')
    }
  }

  const generateInvite = async () => {
    try {
      const inv = await api.createInvite(
        'Join me on Dear Diary — I have something special to share with you.',
      )
      setInviteUrl(inv.invite_url)
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not create invite link.', 'error')
    }
  }

  const copyInvite = async () => {
    if (!inviteUrl) return
    await navigator.clipboard.writeText(inviteUrl)
    setCopied(true)
    showToast('Invite link copied!', 'success')
    window.setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-[#0B2559]/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={`Share ${contentTitle}`}
    >
      <div className="animate-dd-paper dd-paper-card w-full max-w-lg p-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-[#227DFF] flex items-center gap-1">
              <Share2 className="w-3.5 h-3.5" /> Private Username Sharing
            </p>
            <h3 className="font-hand text-3xl font-bold text-[#111827] leading-tight mt-0.5">
              Share "{contentTitle}"
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share modal"
            className="rounded-lg border-2 border-[#111827] p-1 hover:bg-[#F3F4F6] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs text-[#374151] mb-4">
          Only the exact people you select can view this private item. No email address required —
          search by unique <strong>@username</strong>. You can revoke access at any time.
        </p>

        {/* Search input */}
        <div className="relative mb-3">
          <Search className="w-4 h-4 text-[#4B5563] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setSelected(null)
            }}
            placeholder="Enter @username..."
            className="dd-input pl-9"
          />
        </div>

        {/* Search results */}
        {searching && <p className="text-xs text-[#4B5563] mb-3">Searching usernames...</p>}
        {!searching && results.length > 0 && !selected && (
          <ul className="border-2 border-[#111827] rounded-lg divide-y divide-[#111827]/15 bg-white mb-4 max-h-48 overflow-y-auto">
            {results.map((u) => (
              <li key={u.id}>
                <button
                  type="button"
                  onClick={() => setSelected(u)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between hover:bg-[#B8FFF7]/50 text-left cursor-pointer"
                >
                  <div>
                    <p className="font-bold text-sm text-[#111827]">@{u.username}</p>
                    <p className="text-xs text-[#4B5563]">{u.display_name}</p>
                  </div>
                  <span className="text-xs font-bold text-[#227DFF]">
                    {u.relationship === 'friend' ? 'Friend · Select' : 'Select'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {!searching && debouncedQuery.trim() && results.length === 0 && !selected && (
          <div className="rounded-lg bg-[#FAF98A]/60 border border-[#0B2559]/30 p-3 mb-4 text-xs text-[#111827]">
            No registered user matches <strong>@{debouncedQuery.replace(/^@+/, '')}</strong>. They
            might not have an account yet — generate an invite link below!
          </div>
        )}

        {/* Selected user confirmation */}
        {selected && (
          <div className="rounded-lg bg-[#B8FFF7] border-2 border-[#0B2559] p-3.5 mb-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase text-[#0B2559]">Confirm recipient</p>
              <p className="font-bold text-sm text-[#111827]">
                @{selected.username}{' '}
                <span className="font-normal text-[#374151]">({selected.display_name})</span>
              </p>
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void confirmShare()}
              className="dd-btn-primary text-xs py-2 px-3"
            >
              <UserPlus className="w-3.5 h-3.5" />
              {submitting ? 'Sharing...' : 'Share now'}
            </button>
          </div>
        )}

        {/* Currently shared list */}
        <div className="border-t-2 border-[#111827]/15 pt-4 mt-2">
          <h4 className="text-xs font-bold uppercase tracking-wide text-[#374151] mb-2">
            People with access ({activeShares.length})
          </h4>
          {loadingShares ? (
            <p className="text-xs text-[#4B5563]">Loading...</p>
          ) : activeShares.length === 0 ? (
            <p className="text-xs text-[#4B5563] italic">
              Not currently shared directly with anyone.
            </p>
          ) : (
            <ul className="space-y-2 max-h-40 overflow-y-auto">
              {activeShares.map((s) => (
                <li
                  key={s.share_id}
                  className="flex items-center justify-between gap-2 bg-white border border-[#111827]/25 rounded-lg px-3 py-2"
                >
                  <div>
                    <p className="text-sm font-bold text-[#111827]">@{s.recipient_username}</p>
                    <p className="text-[11px] text-[#4B5563]">
                      Shared {formatRelativeTime(s.shared_at)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void revoke(s.share_id, s.recipient_username)}
                    className="inline-flex items-center gap-1 rounded-md bg-[#FEE2E2] hover:bg-[#FECACA] border border-[#991B1B]/40 px-2.5 py-1 text-xs font-bold text-[#991B1B] cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" /> Revoke
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Invite unregistered friend */}
        <div className="border-t-2 border-[#111827]/15 pt-4 mt-4">
          <div className="flex items-center justify-between gap-2 mb-2">
            <p className="text-xs font-bold text-[#111827] flex items-center gap-1.5">
              <Link2 className="w-3.5 h-3.5 text-[#227DFF]" /> Recipient not on Dear Diary yet?
            </p>
            {!inviteUrl && (
              <button
                type="button"
                onClick={() => void generateInvite()}
                className="text-xs font-bold text-[#227DFF] hover:underline cursor-pointer"
              >
                Create invite link
              </button>
            )}
          </div>
          {inviteUrl ? (
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <input readOnly value={inviteUrl} className="dd-input text-xs py-1.5" />
                <button
                  type="button"
                  onClick={() => void copyInvite()}
                  className="dd-btn-secondary py-1.5 px-3 text-xs shrink-0"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
              <p className="text-[11px] text-[#4B5563]">
                This invite link only lets them create an account — your private content stays
                hidden until you explicitly share it with their new username.
              </p>
            </div>
          ) : (
            <p className="text-[11px] text-[#4B5563]">
              Generate a safe registration invite link without exposing any private content.
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
