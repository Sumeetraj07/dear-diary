import { useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Camera, Check, Save, ShieldCheck, UserCheck, UserPlus } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { api } from '../../services/api'
import { uploadAvatar } from '../../services/uploads'
import type { PublicProfile } from '../../types'
import { ErrorState, LoadingState } from '../../components/Common/States'
import { formatShortDate } from '../../utils/dates'

export function ProfilePage() {
  const { username: paramUsername } = useParams()
  const { user, refreshUser } = useAuth()
  const { showToast } = useToast()

  const isOwn = !paramUsername || paramUsername.toLowerCase() === user?.username.toLowerCase()

  const [displayName, setDisplayName] = useState(user?.display_name || '')
  const [bio, setBio] = useState(user?.bio || '')
  const [friendsOnlySharing, setFriendsOnlySharing] = useState(user?.friends_only_sharing || false)
  const [saving, setSaving] = useState(false)
  const [uploadingAvatar, setUploadingAvatar] = useState(false)

  const [other, setOther] = useState<PublicProfile | null>(null)
  const [loadingOther, setLoadingOther] = useState(!isOwn)
  const [errorOther, setErrorOther] = useState<string | null>(null)

  useEffect(() => {
    if (isOwn && user) {
      setDisplayName(user.display_name)
      setBio(user.bio)
      setFriendsOnlySharing(user.friends_only_sharing)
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
          <div className="pt-2">
            {other.relationship === 'friend' ? (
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
          <button type="submit" disabled={saving} className="dd-btn-primary">
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>
    </div>
  )
}
