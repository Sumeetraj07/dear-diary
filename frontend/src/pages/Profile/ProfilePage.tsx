import { useEffect, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  AlertTriangle,
  Ban,
  Camera,
  Check,
  FileText,
  Save,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { api } from '../../services/api'
import { uploadAvatar } from '../../services/uploads'
import type { BlockedUserItem, PublicProfile } from '../../types'
import { ErrorState, LoadingState } from '../../components/Common/States'
import { formatShortDate } from '../../utils/dates'

export function ProfilePage() {
  const { username: paramUsername } = useParams()
  const navigate = useNavigate()
  const { user, savedAccounts, refreshUser, logout, switchAccount, forgetAccount } = useAuth()
  const { showToast } = useToast()

  const isOwn = !paramUsername || paramUsername.toLowerCase() === user?.username.toLowerCase()

  const [displayName, setDisplayName] = useState(user?.display_name || '')
  const [bio, setBio] = useState(user?.bio || '')
  const [friendsOnlySharing, setFriendsOnlySharing] = useState(user?.friends_only_sharing || false)
  const [saving, setSaving] = useState(false)
  const [uploadingAvatar, setUploadingAvatar] = useState(false)

  const [blockedUsers, setBlockedUsers] = useState<BlockedUserItem[]>([])
  const [loadingBlocked, setLoadingBlocked] = useState(false)
  const [unblockingId, setUnblockingId] = useState<string | null>(null)

  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deletePassword, setDeletePassword] = useState('')
  const [deleteConfirmUsername, setDeleteConfirmUsername] = useState('')
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)

  const [other, setOther] = useState<PublicProfile | null>(null)
  const [loadingOther, setLoadingOther] = useState(!isOwn)
  const [errorOther, setErrorOther] = useState<string | null>(null)
  const [otherBlockBusy, setOtherBlockBusy] = useState(false)

  useEffect(() => {
    if (isOwn && user) {
      setDisplayName(user.display_name)
      setBio(user.bio)
      setFriendsOnlySharing(user.friends_only_sharing)
      setLoadingBlocked(true)
      api
        .listBlockedUsers()
        .then((res) => setBlockedUsers(res.items || []))
        .catch(() => setBlockedUsers([]))
        .finally(() => setLoadingBlocked(false))
      return
    }
    if (!isOwn && paramUsername) {
      setLoadingOther(true)
      setErrorOther(null)
      api
        .getUserProfile(paramUsername)
        .then((res) => setOther(res))
        .catch((err) => setErrorOther(err instanceof Error ? err.message : 'User not found.'))
        .finally(() => setLoadingOther(false))
    }
  }, [isOwn, paramUsername, user])

  useEffect(() => {
    if (!deleteOpen) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [deleteOpen])

  const handleUnblock = async (blockId: string) => {
    setUnblockingId(blockId)
    try {
      await api.unblockById(blockId)
      setBlockedUsers((prev) => prev.filter((b) => b.id !== blockId))
      showToast('User unblocked.', 'success')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not unblock user.', 'error')
    } finally {
      setUnblockingId(null)
    }
  }

  const handleDeleteAccount = async (e: FormEvent) => {
    e.preventDefault()
    const requiresPassword = user?.has_password !== false
    if (requiresPassword && !deletePassword) {
      setDeleteError('Please enter your password to confirm deletion.')
      return
    }
    if (!requiresPassword && deleteConfirmUsername.trim().replace(/^@+/, '').toLowerCase() !== user?.username.toLowerCase()) {
      setDeleteError(`Please type your exact username (${user?.username}) to confirm.`)
      return
    }
    setDeleting(true)
    setDeleteError(null)
    try {
      await api.deleteAccount(
        requiresPassword
          ? { password: deletePassword }
          : { confirm_username: deleteConfirmUsername.trim() },
      )
      await logout()
      showToast('Your account has been permanently deleted.', 'info')
      navigate('/', { replace: true })
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Could not delete account.')
    } finally {
      setDeleting(false)
    }
  }

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      await api.updateMe({
        display_name: displayName.trim(),
        bio: bio.trim(),
        friends_only_sharing: friendsOnlySharing,
      })
      await refreshUser()
      showToast('Profile and privacy settings saved!', 'success')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update profile.', 'error')
    } finally {
      setSaving(false)
    }
  }

  const handleAvatar = async (file?: File) => {
    if (!file) return
    setUploadingAvatar(true)
    try {
      await uploadAvatar(file)
      await refreshUser()
      showToast('Avatar updated!', 'success')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Avatar upload failed.', 'error')
    } finally {
      setUploadingAvatar(false)
    }
  }

  if (!isOwn) {
    if (loadingOther) {
      return (
        <div className="dd-shell py-14">
          <LoadingState label="Loading profile..." />
        </div>
      )
    }
    if (errorOther || !other) {
      return (
        <div className="dd-shell py-14 text-center space-y-4">
          <ErrorState message={errorOther || 'Profile not found.'} />
          <Link to="/friends" className="dd-btn-secondary inline-flex">
            Back to Friends
          </Link>
        </div>
      )
    }
    return (
      <div className="dd-shell py-12 max-w-xl mx-auto animate-dd-fade">
        <div className="dd-paper-card p-8 text-center space-y-4">
          <div className="w-24 h-24 rounded-full mx-auto border-2 border-[#0B2559] bg-[#227DFF] overflow-hidden flex items-center justify-center">
            {other.avatar_url ? (
              <img src={other.avatar_url} alt={other.username} className="w-full h-full object-cover" />
            ) : (
              <span className="font-hand text-5xl font-bold text-[#F7FE53]">
                {other.display_name.charAt(0).toUpperCase()}
              </span>
            )}
          </div>
          <div>
            <h1 className="font-hand text-5xl font-bold text-[#111827] leading-none">
              {other.display_name}
            </h1>
            <p className="text-sm font-bold text-[#227DFF] mt-1">@{other.username}</p>
          </div>
          {other.bio && <p className="text-sm text-[#374151] leading-relaxed">{other.bio}</p>}
          <div className="pt-2 flex flex-col items-center gap-3">
            {other.is_blocked ? (
              <button
                type="button"
                disabled={otherBlockBusy}
                onClick={async () => {
                  if (!other.block_id) return
                  setOtherBlockBusy(true)
                  try {
                    await api.unblockById(other.block_id)
                    setOther({ ...other, is_blocked: false, block_id: null, relationship: 'none' })
                    showToast(`Unblocked @${other.username}.`, 'success')
                  } catch (err) {
                    showToast(err instanceof Error ? err.message : 'Could not unblock user.', 'error')
                  } finally {
                    setOtherBlockBusy(false)
                  }
                }}
                className="dd-btn-secondary text-sm"
              >
                <Ban className="w-4 h-4" />
                {otherBlockBusy ? 'Unblocking...' : 'Unblock User'}
              </button>
            ) : other.relationship === 'friend' ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#B8FFF7] text-[#0B2559] border-2 border-[#0B2559] px-4 py-1.5 text-sm font-bold">
                <UserCheck className="w-4 h-4" /> Accepted Friend
              </span>
            ) : other.relationship === 'pending_sent' ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F3F4F6] text-[#374151] border border-[#0B2559]/40 px-4 py-1.5 text-sm font-bold">
                <Check className="w-4 h-4" /> Friend request sent
              </span>
            ) : other.relationship === 'pending_received' && other.pending_request_id ? (
              <button
                type="button"
                onClick={async () => {
                  await api.acceptFriendRequest(other.pending_request_id!)
                  setOther({ ...other, relationship: 'friend' })
                  showToast(`You and @${other.username} are now friends!`, 'success')
                }}
                className="dd-btn-primary"
              >
                <UserCheck className="w-4 h-4" /> Accept Friend Request
              </button>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  try {
                    await api.sendFriendRequest(other.username)
                    setOther({ ...other, relationship: 'pending_sent' })
                    showToast(`Friend request sent to @${other.username}!`, 'success')
                  } catch (err) {
                    showToast(err instanceof Error ? err.message : 'Request failed.', 'error')
                  }
                }}
                className="dd-btn-primary"
              >
                <UserPlus className="w-4 h-4" /> Send Friend Request
              </button>
            )}

            {!other.is_blocked && (
              <button
                type="button"
                disabled={otherBlockBusy}
                onClick={async () => {
                  setOtherBlockBusy(true)
                  try {
                    await api.blockUser(other.username)
                    const refreshed = await api.getUserProfile(other.username)
                    setOther(refreshed)
                    showToast(`Blocked @${other.username}.`, 'info')
                  } catch (err) {
                    showToast(err instanceof Error ? err.message : 'Could not block user.', 'error')
                  } finally {
                    setOtherBlockBusy(false)
                  }
                }}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#991B1B] hover:underline cursor-pointer"
              >
                <Ban className="w-3.5 h-3.5" />
                {otherBlockBusy ? 'Blocking...' : `Block @${other.username}`}
              </button>
            )}
          </div>
          <p className="text-[11px] text-[#4B5563] pt-2">
            Only public profile fields are shown here. Private writings and photos are never
            exposed.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="dd-shell py-8 sm:py-12 max-w-2xl mx-auto space-y-7 animate-dd-fade">
      <div className="text-center">
        <div className="dd-blue-pill mb-3">
          <h1 className="font-hand text-5xl sm:text-6xl font-bold leading-none px-3">
            Your Profile
          </h1>
        </div>
        <p className="text-sm font-bold text-[#1562D8]">
          @{user?.username} · Member since {formatShortDate(user?.created_at)}
        </p>
      </div>

      <form onSubmit={(e) => void saveProfile(e)} className="dd-paper-card p-6 sm:p-8 space-y-5">
        <div className="flex flex-col sm:flex-row items-center gap-5 pb-5 border-b border-[#111827]/15">
          <div className="w-20 h-20 rounded-full border-2 border-[#0B2559] bg-[#227DFF] overflow-hidden flex items-center justify-center shrink-0">
            {user?.avatar_url ? (
              <img src={user.avatar_url} alt={user.username} className="w-full h-full object-cover" />
            ) : (
              <span className="font-hand text-4xl font-bold text-[#F7FE53]">
                {user?.display_name?.charAt(0).toUpperCase()}
              </span>
            )}
          </div>
          <div className="text-center sm:text-left space-y-1.5">
            <p className="font-bold text-base text-[#111827]">@{user?.username}</p>
            <p className="text-xs text-[#4B5563]">{user?.email}</p>
            <label className="dd-btn-secondary text-xs py-1.5 px-3 inline-flex cursor-pointer">
              <Camera className="w-3.5 h-3.5" />
              {uploadingAvatar ? 'Uploading...' : 'Upload avatar'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                onChange={(e) => void handleAvatar(e.target.files?.[0])}
              />
            </label>
          </div>
        </div>

        <div>
          <label htmlFor="prof-dn" className="block text-sm font-bold text-[#111827] mb-1">
            Display name
          </label>
          <input
            id="prof-dn"
            type="text"
            required
            maxLength={80}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="dd-input"
          />
        </div>

        <div>
          <label htmlFor="prof-bio" className="block text-sm font-bold text-[#111827] mb-1">
            Bio
          </label>
          <textarea
            id="prof-bio"
            rows={3}
            maxLength={500}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="A few words about what you like to write or remember..."
            className="dd-input resize-y"
          />
        </div>

        <label className="flex items-start gap-3 rounded-lg bg-[#E0F2FE] border-2 border-[#0B2559]/40 p-4 cursor-pointer">
          <input
            type="checkbox"
            checked={friendsOnlySharing}
            onChange={(e) => setFriendsOnlySharing(e.target.checked)}
            className="mt-1 w-4 h-4 accent-[#227DFF]"
          />
          <div>
            <p className="font-bold text-sm text-[#111827] flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#227DFF]" /> Restrict direct sharing to accepted
              friends only
            </p>
            <p className="text-xs text-[#374151] mt-0.5 leading-relaxed">
              Off by default so you can share any story or page directly with any registered
              @username. Turn on if you want an extra guardrail requiring accepted friendship first.
            </p>
          </div>
        </label>

        <div className="flex justify-end pt-2">
          <button type="submit" disabled={saving} className="dd-btn-primary w-full sm:w-auto">
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>

      {/* Accounts on this device */}
      <section className="dd-paper-card p-5 sm:p-6 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-hand text-3xl font-bold text-[#111827] leading-none">
              Accounts on this device
            </h2>
            <p className="text-xs text-[#4B5563] mt-1">
              Stay signed in to multiple accounts and switch anytime with one tap.
            </p>
          </div>
          <Link
            to="/login?addAccount=1"
            className="dd-btn-yellow text-xs py-2 px-3.5 shrink-0 justify-center"
          >
            <UserPlus className="w-3.5 h-3.5" /> Add another account
          </Link>
        </div>

        <ul className="divide-y divide-[#0B2559]/15">
          {savedAccounts.map((acc) => {
            const isActive = acc.id === user?.id
            return (
              <li
                key={acc.id}
                className="py-2.5 flex flex-wrap items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {acc.avatar_url ? (
                    <img
                      src={acc.avatar_url}
                      alt={`@${acc.username}`}
                      className="w-9 h-9 rounded-full object-cover border border-[#0B2559]/40 shrink-0"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-full border border-[#0B2559]/40 bg-[#227DFF] flex items-center justify-center shrink-0">
                      <span className="font-hand text-xl font-bold text-[#F7FE53]">
                        {acc.display_name.charAt(0).toUpperCase()}
                      </span>
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#111827] truncate">@{acc.username}</p>
                    <p className="text-[11px] text-[#4B5563] truncate">
                      {acc.display_name} {isActive ? '· Active' : ''}
                    </p>
                  </div>
                </div>
                {isActive ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#B8FFF7] border border-[#0B2559] px-2.5 py-1 text-[11px] font-bold text-[#0B2559] shrink-0">
                    <Check className="w-3 h-3" /> Current
                  </span>
                ) : (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => switchAccount(acc.id)}
                      className="dd-btn-primary text-xs py-1 px-3"
                    >
                      Switch
                    </button>
                    <button
                      type="button"
                      onClick={() => forgetAccount(acc.id)}
                      aria-label={`Remove @${acc.username}`}
                      className="p-1.5 rounded-lg border border-[#0B2559]/25 text-[#6B7280] hover:text-[#991B1B] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      </section>

      {/* Blocked Users */}
      <section className="dd-paper-card p-5 sm:p-7 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-hand text-3xl sm:text-4xl font-bold text-[#111827] leading-none flex items-center gap-2">
              <Ban className="w-6 h-6 text-[#374151] shrink-0" /> Blocked Users
            </h2>
            <p className="text-xs text-[#4B5563] mt-1">
              Blocked authors are hidden from your Opinion Wall. Anonymous blocks never reveal
              identities.
            </p>
          </div>
        </div>
        {loadingBlocked ? (
          <p className="text-xs font-semibold text-[#4B5563]">Loading blocked list...</p>
        ) : blockedUsers.length === 0 ? (
          <p className="text-xs font-semibold text-[#4B5563] bg-[#F9FAFB] border border-[#0B2559]/15 rounded-lg p-3">
            You haven’t blocked anyone.
          </p>
        ) : (
          <ul className="divide-y divide-[#0B2559]/15">
            {blockedUsers.map((b) => (
              <li
                key={b.id}
                className="py-2.5 flex flex-wrap items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {!b.is_anonymous && b.avatar_url && (
                    <img
                      src={b.avatar_url}
                      alt={b.display_name}
                      className="w-8 h-8 rounded-full object-cover border border-[#0B2559]/40 shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#111827] truncate">{b.display_name}</p>
                    <p className="text-[11px] text-[#4B5563]">
                      {b.is_anonymous || !b.username
                        ? 'Blocked from Opinion Wall'
                        : `@${b.username}`}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={unblockingId === b.id}
                  onClick={() => void handleUnblock(b.id)}
                  className="dd-btn-secondary text-xs py-1.5 px-3 shrink-0"
                >
                  {unblockingId === b.id ? 'Unblocking...' : 'Unblock'}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Privacy & Legal */}
      <section className="dd-paper-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <FileText className="w-5 h-5 text-[#227DFF] mt-0.5 shrink-0" />
          <div>
            <h2 className="font-bold text-sm text-[#111827]">Privacy Policy & Data Controls</h2>
            <p className="text-xs text-[#4B5563] mt-0.5">
              Review how Dear Diary stores, protects, and deletes your personal data.
            </p>
          </div>
        </div>
        <Link to="/privacy" className="dd-btn-secondary text-xs py-2 px-4 shrink-0 text-center">
          Read Privacy Policy
        </Link>
      </section>

      {/* Danger Zone — Delete Account */}
      <section
        id="delete-account"
        className="rounded-xl border-2 border-[#991B1B] bg-[#FEE2E2]/80 p-5 sm:p-6 space-y-3"
      >
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-[#DC2626] mt-0.5 shrink-0" />
          <div>
            <h2 className="font-bold text-sm text-[#7F1D1D]">Delete Account</h2>
            <p className="text-xs text-[#7F1D1D]/90 mt-0.5 leading-relaxed">
              Permanently deletes your account, opinions, weekly thoughts, stories, chapters,
              memory pages, uploaded photos, friendships, and notifications. This cannot be undone.
            </p>
          </div>
        </div>
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => {
              setDeletePassword('')
              setDeleteConfirmUsername('')
              setDeleteError(null)
              setDeleteOpen(true)
            }}
            className="dd-btn-danger text-sm w-full sm:w-auto"
          >
            <Trash2 className="w-4 h-4" /> Delete My Account
          </button>
        </div>
      </section>

      {/* Password-Confirmed Delete Account Modal */}
      {deleteOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[92] h-[100dvh] w-screen flex items-center justify-center p-3 sm:p-4 bg-[#0B2559]/75 backdrop-blur-[2px]"
            role="dialog"
            aria-modal="true"
            aria-label="Delete account confirmation"
            onClick={() => !deleting && setDeleteOpen(false)}
          >
            <form
              onSubmit={(e) => void handleDeleteAccount(e)}
              onClick={(e) => e.stopPropagation()}
              className="animate-dd-paper dd-paper-card w-full max-w-md p-5 sm:p-6 max-h-[92dvh] overflow-y-auto space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wide text-[#991B1B] flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" /> Permanent Action
                  </p>
                  <h3 className="font-hand text-3xl sm:text-4xl font-bold text-[#111827] leading-none mt-0.5">
                    Delete your account?
                  </h3>
                </div>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setDeleteOpen(false)}
                  aria-label="Close delete account dialog"
                  className="rounded-lg border-2 border-[#111827] p-1 hover:bg-[#F3F4F6] cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <p className="text-xs sm:text-sm text-[#374151] leading-relaxed">
                This will permanently remove <strong>@{user?.username}</strong> and all of your
                writings, stories, pages, photos, and connections.{' '}
                {user?.has_password === false
                  ? `Type your username (${user?.username}) to confirm.`
                  : 'Enter your current password to confirm.'}
              </p>

              {user?.has_password === false ? (
                <div>
                  <label htmlFor="delete-uname" className="block text-xs font-bold text-[#111827] mb-1">
                    Type <span className="text-[#991B1B]">{user?.username}</span> to confirm
                  </label>
                  <input
                    id="delete-uname"
                    type="text"
                    required
                    value={deleteConfirmUsername}
                    onChange={(e) => setDeleteConfirmUsername(e.target.value)}
                    placeholder={user?.username}
                    className="dd-input text-sm"
                  />
                </div>
              ) : (
                <div>
                  <label htmlFor="delete-pw" className="block text-xs font-bold text-[#111827] mb-1">
                    Current password
                  </label>
                  <input
                    id="delete-pw"
                    type="password"
                    required
                    autoComplete="current-password"
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                    placeholder="Enter your password"
                    className="dd-input text-sm"
                  />
                </div>
              )}

              {deleteError && (
                <p className="text-xs font-bold text-[#991B1B] bg-[#FEE2E2] border border-[#991B1B] rounded-lg px-3 py-2">
                  {deleteError}
                </p>
              )}

              <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setDeleteOpen(false)}
                  className="dd-btn-secondary py-2 text-sm"
                >
                  Cancel
                </button>
                <button type="submit" disabled={deleting} className="dd-btn-danger py-2 text-sm">
                  <Trash2 className="w-4 h-4" />
                  {deleting ? 'Deleting...' : 'Permanently Delete'}
                </button>
              </div>
            </form>
          </div>,
          document.body,
        )}
    </div>
  )
}
