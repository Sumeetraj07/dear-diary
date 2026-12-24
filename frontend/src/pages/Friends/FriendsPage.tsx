import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Check,
  Copy,
  Link2,
  Search,
  UserCheck,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react'
import { api } from '../../services/api'
import { useDebounce } from '../../hooks/useDebounce'
import { useToast } from '../../context/ToastContext'
import type { FriendItem, FriendRequestItem, PublicProfile } from '../../types'
import { ConfirmModal } from '../../components/Modals/ConfirmModal'
import { ErrorState, LoadingState } from '../../components/Common/States'
import { formatShortDate } from '../../utils/dates'

export function FriendsPage() {
  const { showToast } = useToast()

  const [friends, setFriends] = useState<FriendItem[]>([])
  const [incoming, setIncoming] = useState<FriendRequestItem[]>([])
  const [outgoing, setOutgoing] = useState<FriendRequestItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [query, setQuery] = useState('')
  const debouncedQuery = useDebounce(query, 260)
  const [results, setResults] = useState<PublicProfile[]>([])
  const [searching, setSearching] = useState(false)

  const [inviteNote, setInviteNote] = useState('')
  const [inviteUrl, setInviteUrl] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const [removeTarget, setRemoveTarget] = useState<FriendItem | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [frList, reqs] = await Promise.all([api.listFriends(), api.listFriendRequests()])
      setFriends(frList)
      setIncoming(reqs.incoming)
      setOutgoing(reqs.outgoing)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load friends.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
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
  }, [debouncedQuery])

  const sendRequest = async (username: string) => {
    try {
      await api.sendFriendRequest(username)
      showToast(`Friend request sent to @${username}!`, 'success')
      setResults((prev) =>
        prev.map((u) => (u.username === username ? { ...u, relationship: 'pending_sent' } : u)),
      )
      await load()
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not send request.', 'error')
    }
  }

  const acceptRequest = async (id: string, username: string) => {
    try {
      await api.acceptFriendRequest(id)
      showToast(`You and @${username} are now friends!`, 'success')
      await load()
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not accept request.', 'error')
    }
  }

  const rejectRequest = async (id: string) => {
    try {
      await api.rejectFriendRequest(id)
      showToast('Request declined.', 'info')
      await load()
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Action failed.', 'error')
    }
  }

  const cancelRequest = async (id: string) => {
    try {
      await api.cancelFriendRequest(id)
      showToast('Request cancelled.', 'info')
      await load()
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Action failed.', 'error')
    }
  }

  const confirmRemoveFriend = async () => {
    if (!removeTarget) return
    try {
      await api.removeFriend(removeTarget.id)
      showToast(`Removed @${removeTarget.username} from friends.`, 'success')
      setRemoveTarget(null)
      await load()
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Remove failed.', 'error')
    }
  }

  const createInvite = async () => {
    try {
      const inv = await api.createInvite(inviteNote.trim())
      setInviteUrl(inv.invite_url)
      showToast('Invite link ready!', 'success')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not create invite.', 'error')
    }
  }

  const copyInvite = async () => {
    if (!inviteUrl) return
    await navigator.clipboard.writeText(inviteUrl)
    setCopied(true)
    showToast('Copied invite link!', 'success')
    window.setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="dd-shell py-8 sm:py-12 max-w-5xl mx-auto space-y-8 animate-dd-fade">
      <div className="text-center">
        <div className="dd-blue-pill mb-3">
          <h1 className="font-hand text-5xl sm:text-6xl font-bold leading-none px-3">Friends</h1>
        </div>
        <p className="text-sm sm:text-base font-medium text-[#374151] max-w-xl mx-auto">
          Find people by their unique <strong>@username</strong>. Accepted friends can see each
          other's usernames on published opinions and weekly thoughts.
        </p>
      </div>

      {/* Username Search */}
      <section className="dd-blue-panel p-6 sm:p-8 space-y-4">
        <h2 className="font-hand text-4xl font-bold text-[#F7FE53] leading-none">
          Search by @username
        </h2>
        <div className="relative max-w-lg">
          <Search className="w-4 h-4 text-[#4B5563] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a username or name..."
            className="dd-input pl-9"
          />
        </div>
        {searching && <p className="text-xs text-white/90">Searching...</p>}
        {!searching && results.length > 0 && (
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            {results.map((u) => (
              <li
                key={u.id}
                className="rounded-xl bg-[#FFFDF4] border-2 border-[#0B2559] p-4 flex items-center justify-between gap-3"
              >
                <Link to={`/u/${u.username}`} className="flex items-center gap-3 min-w-0">
                  {u.avatar_url && (
                    <img
                      src={u.avatar_url}
                      alt={`@${u.username}`}
                      className="w-9 h-9 rounded-full object-cover border border-[#0B2559]/40 shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="font-bold text-sm text-[#111827] hover:text-[#227DFF] truncate">
                      @{u.username}
                    </p>
                    <p className="text-xs text-[#4B5563] truncate">{u.display_name}</p>
                  </div>
                </Link>
                {u.relationship === 'friend' ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#B8FFF7] text-[#0B2559] border border-[#0B2559] px-2.5 py-1 text-xs font-bold shrink-0">
                    <UserCheck className="w-3.5 h-3.5" /> Friend
                  </span>
                ) : u.relationship === 'pending_sent' ? (
                  <span className="text-xs font-bold text-[#4B5563] shrink-0">Requested</span>
                ) : u.relationship === 'pending_received' && u.pending_request_id ? (
                  <button
                    type="button"
                    onClick={() => void acceptRequest(u.pending_request_id!, u.username)}
                    className="dd-btn-primary text-xs py-1.5 px-3 shrink-0"
                  >
                    Accept
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void sendRequest(u.username)}
                    className="dd-btn-primary text-xs py-1.5 px-3 shrink-0"
                  >
                    <UserPlus className="w-3.5 h-3.5" /> Add
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {!searching && debouncedQuery.trim() && results.length === 0 && (
          <p className="text-sm text-white/90">
            No registered user matches <strong>@{debouncedQuery.replace(/^@+/, '')}</strong>.
          </p>
        )}
      </section>

      {loading ? (
        <LoadingState label="Loading your circle..." />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void load()} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Incoming & Outgoing Requests */}
          <section className="dd-paper-card p-6 space-y-5">
            <div>
              <h2 className="font-hand text-3xl font-bold text-[#111827] mb-3">
                Incoming Requests ({incoming.length})
              </h2>
              {incoming.length === 0 ? (
                <p className="text-sm text-[#4B5563]">No pending friend requests right now.</p>
              ) : (
                <ul className="space-y-2.5">
                  {incoming.map((r) => (
                    <li
                      key={r.id}
                      className="flex items-center justify-between gap-3 rounded-lg bg-[#E0F2FE] border border-[#0B2559]/30 p-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {r.other_avatar_url && (
                          <img
                            src={r.other_avatar_url}
                            alt={`@${r.other_username}`}
                            className="w-9 h-9 rounded-full object-cover border border-[#0B2559]/40 shrink-0"
                          />
                        )}
                        <div className="min-w-0">
                          <p className="font-bold text-sm text-[#111827] truncate">@{r.other_username}</p>
                          <p className="text-xs text-[#374151] truncate">{r.other_display_name}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void acceptRequest(r.id, r.other_username)}
                          className="dd-btn-primary text-xs py-1 px-2.5"
                        >
                          <Check className="w-3.5 h-3.5" /> Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => void rejectRequest(r.id)}
                          aria-label="Decline"
                          className="dd-btn-secondary text-xs py-1 px-2"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="border-t border-[#111827]/15 pt-4">
              <h3 className="font-hand text-2xl font-bold text-[#111827] mb-2">
                Sent Requests ({outgoing.length})
              </h3>
              {outgoing.length === 0 ? (
                <p className="text-xs text-[#4B5563]">No outgoing pending requests.</p>
              ) : (
                <ul className="space-y-2">
                  {outgoing.map((r) => (
                    <li
                      key={r.id}
                      className="flex items-center justify-between gap-3 rounded-lg bg-white border border-[#111827]/20 px-3 py-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {r.other_avatar_url && (
                          <img
                            src={r.other_avatar_url}
                            alt={`@${r.other_username}`}
                            className="w-7 h-7 rounded-full object-cover border border-[#0B2559]/40 shrink-0"
                          />
                        )}
                        <span className="text-sm font-bold text-[#111827] truncate">@{r.other_username}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void cancelRequest(r.id)}
                        className="text-xs font-bold text-[#991B1B] hover:underline cursor-pointer"
                      >
                        Cancel
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          {/* Accepted Friends */}
          <section className="dd-paper-card p-6 space-y-4">
            <h2 className="font-hand text-3xl font-bold text-[#111827]">
              Accepted Friends ({friends.length})
            </h2>
            {friends.length === 0 ? (
              <p className="text-sm text-[#4B5563]">
                You haven't added any friends yet. Remember — direct story & page sharing still
                works with any registered @username!
              </p>
            ) : (
              <ul className="space-y-2.5">
                {friends.map((f) => (
                  <li
                    key={f.id}
                    className="flex items-center justify-between gap-3 rounded-lg bg-[#B8FFF7]/55 border border-[#0B2559]/30 p-3"
                  >
                    <Link to={`/u/${f.username}`} className="flex items-center gap-3 min-w-0">
                      {f.avatar_url && (
                        <img
                          src={f.avatar_url}
                          alt={`@${f.username}`}
                          className="w-9 h-9 rounded-full object-cover border border-[#0B2559]/40 shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-[#111827] hover:text-[#227DFF] truncate">
                          @{f.username}
                        </p>
                        <p className="text-xs text-[#374151] truncate">
                          {f.display_name} · Friends since {formatShortDate(f.friends_since)}
                        </p>
                      </div>
                    </Link>
                    <button
                      type="button"
                      onClick={() => setRemoveTarget(f)}
                      className="inline-flex items-center gap-1 rounded-md bg-white hover:bg-[#FEE2E2] border border-[#991B1B]/40 px-2.5 py-1 text-xs font-bold text-[#991B1B] cursor-pointer shrink-0"
                    >
                      <UserMinus className="w-3.5 h-3.5" /> Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* Invite Friends Card */}
      <section className="dd-paper-card p-6 sm:p-8 space-y-4">
        <div className="flex items-center gap-2">
          <Link2 className="w-5 h-5 text-[#227DFF]" />
          <h2 className="font-hand text-3xl font-bold text-[#111827]">
            Invite friends to Dear Diary
          </h2>
        </div>
        <p className="text-xs sm:text-sm text-[#374151]">
          Create a personal invitation link for a friend who doesn't have an account yet. Invite
          links never expose your private writings or photos.
        </p>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={inviteNote}
            onChange={(e) => setInviteNote(e.target.value)}
            maxLength={280}
            placeholder="Optional note (e.g. Save your college stories here!)"
            className="dd-input flex-1"
          />
          <button type="button" onClick={() => void createInvite()} className="dd-btn-primary shrink-0">
            Generate Invite Link
          </button>
        </div>
        {inviteUrl && (
          <div className="flex items-center gap-2">
            <input readOnly value={inviteUrl} className="dd-input text-xs font-mono" />
            <button type="button" onClick={() => void copyInvite()} className="dd-btn-secondary text-xs py-2.5 px-3 shrink-0">
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              Copy
            </button>
          </div>
        )}
      </section>

      <ConfirmModal
        open={Boolean(removeTarget)}
        title="Remove friend?"
        description={`Removing @${removeTarget?.username} means they will see your future and existing published opinions as Anonymous.`}
        confirmLabel="Remove friend"
        onConfirm={() => void confirmRemoveFriend()}
        onCancel={() => setRemoveTarget(null)}
      />
    </div>
  )
}
