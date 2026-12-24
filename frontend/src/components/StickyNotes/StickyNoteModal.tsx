import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AtSign, EyeOff, Globe, ImagePlus, Loader2, Lock, Music2, Pause, Play, Search, Trash2, X } from 'lucide-react'
import { api } from '../../services/api'
import { useDebounce } from '../../hooks/useDebounce'
import type { FriendItem, NoteImageItem, NoteSong, OpinionItem, PublicProfile } from '../../types'
import { NOTE_COLORS, formatBytes } from '../../utils/validation'
import { YouTubeClipPlayer, type YouTubeClipPlayerHandle } from './YouTubeClipPlayer'

interface StickyNoteModalProps {
  open: boolean
  mode: 'opinion' | 'weekly_thought'
  initial?: OpinionItem | null
  saving?: boolean
  onClose: () => void
  onSave: (data: {
    title: string
    content: string
    note_color: string
    week_label?: string
    publishNow: boolean
    newFiles: File[]
    song: NoteSong | null
    completely_anonymous: boolean
    tagged_usernames: string[]
  }) => Promise<void>
  onRemoveExistingImage?: (noteId: string, imageId: string) => Promise<void>
}

function fmtSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${m}:${r.toString().padStart(2, '0')}`
}

const WAVE_BARS = [
  32, 54, 42, 74, 88, 60, 48, 92, 78, 56, 40, 68, 96, 82, 50, 64, 84, 70, 44, 58, 90, 76, 52, 38,
  66, 80, 62, 46, 72, 36,
]

export function StickyNoteModal({
  open,
  mode,
  initial,
  saving = false,
  onClose,
  onSave,
  onRemoveExistingImage,
}: StickyNoteModalProps) {
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [noteColor, setNoteColor] = useState<string>('#B8FFF7')
  const [weekLabel, setWeekLabel] = useState('')
  const [completelyAnonymous, setCompletelyAnonymous] = useState(false)
  const [friends, setFriends] = useState<FriendItem[]>([])
  const [taggedUsernames, setTaggedUsernames] = useState<string[]>([])
  const [mentionQuery, setMentionQuery] = useState<string | null>(null)
  const [tagSearch, setTagSearch] = useState('')
  const [userSuggestions, setUserSuggestions] = useState<PublicProfile[]>([])
  const [tagPickerOpen, setTagPickerOpen] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const activeTagQuery = (mentionQuery ?? (tagPickerOpen ? tagSearch.trim().replace(/^@+/, '').toLowerCase() : '')).trim()
  const debouncedTagQuery = useDebounce(activeTagQuery, 220)
  const [existingImages, setExistingImages] = useState<NoteImageItem[]>([])
  const [newFiles, setNewFiles] = useState<File[]>([])
  const [previewUrls, setPreviewUrls] = useState<string[]>([])
  const [removingId, setRemovingId] = useState<string | null>(null)
  const [song, setSong] = useState<NoteSong | null>(null)
  const [songQuery, setSongQuery] = useState('')
  const debouncedSongQuery = useDebounce(songQuery, 350)
  const [songSource, setSongSource] = useState<'youtube' | 'itunes'>('youtube')
  const [songSearchNote, setSongSearchNote] = useState<string | null>(null)
  const [songResults, setSongResults] = useState<NoteSong[]>([])
  const [searchingSongs, setSearchingSongs] = useState(false)
  const [manualSongOpen, setManualSongOpen] = useState(false)
  const [manualTitle, setManualTitle] = useState('')
  const [manualArtist, setManualArtist] = useState('')
  const [manualLink, setManualLink] = useState('')
  const [previewPlaying, setPreviewPlaying] = useState(false)
  const [clipDuration, setClipDuration] = useState(30)
  const [clipStart, setClipStart] = useState(0)
  const [clipEnd, setClipEnd] = useState(30)
  const [playheadSec, setPlayheadSec] = useState(0)
  const clipStartRef = useRef(0)
  const clipEndRef = useRef(30)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const ytRef = useRef<YouTubeClipPlayerHandle | null>(null)
  const [error, setError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    clipStartRef.current = clipStart
  }, [clipStart])

  useEffect(() => {
    clipEndRef.current = clipEnd
  }, [clipEnd])

  useEffect(() => {
    if (open) {
      setTitle(initial?.title || '')
      setContent(initial?.content || '')
      setNoteColor(initial?.note_color || (mode === 'weekly_thought' ? '#C4FFF9' : '#B8FFF7'))
      setWeekLabel(initial?.week_label || '')
      setCompletelyAnonymous(Boolean(initial?.completely_anonymous))
      setTaggedUsernames(
        (initial?.tagged_users || [])
          .map((t) => t.username)
          .filter((u): u is string => Boolean(u)),
      )
      setMentionQuery(null)
      setTagSearch('')
      setUserSuggestions([])
      setTagPickerOpen(false)
      api
        .listFriends()
        .then((list) => setFriends(list || []))
        .catch(() => setFriends([]))
      setExistingImages(initial?.images || [])
      setNewFiles([])
      const initSong = initial?.song || null
      setSong(initSong)
      const isYt = Boolean(initSong?.youtube_id)
      const initStart = initSong?.start_sec ?? 0
      const initDur = isYt ? Math.max(180, (initSong?.end_sec ?? 30) + 1) : 30
      const initEnd = initSong?.end_sec ?? (isYt ? 30 : 30)
      setClipDuration(initDur)
      setClipStart(initStart)
      setClipEnd(Math.max(initStart + 1, initEnd))
      setPlayheadSec(initStart)
      setSongQuery('')
      setSongResults([])
      setSongSearchNote(null)
      setManualSongOpen(false)
      setManualTitle('')
      setManualArtist('')
      setManualLink('')
      setPreviewPlaying(false)
      setError(null)
    } else if (audioRef.current) {
      audioRef.current.pause()
      setPreviewPlaying(false)
    }
  }, [open, initial, mode])

  useEffect(() => {
    if (!open || (!tagPickerOpen && mentionQuery === null)) {
      setUserSuggestions([])
      return
    }
    if (debouncedTagQuery.length < 2) {
      setUserSuggestions([])
      return
    }
    let active = true
    api
      .searchUsers(debouncedTagQuery)
      .then((res) => {
        if (active) setUserSuggestions(res || [])
      })
      .catch(() => {
        if (active) setUserSuggestions([])
      })
    return () => {
      active = false
    }
  }, [open, tagPickerOpen, mentionQuery, debouncedTagQuery])

  useEffect(() => {
    if (!open) return
    const q = debouncedSongQuery.trim()
    if (!q || q.length < 2) {
      setSongResults([])
      setSongSearchNote(null)
      return
    }
    let active = true
    setSearchingSongs(true)
    setSongSearchNote(null)

    const runSearch = async () => {
      if (songSource === 'itunes') {
        // Call Apple's CORS-enabled iTunes Search API directly from the user's device
        // so Cloudflare Worker shared edge IPs never get rate-limited/blocked.
        const url = `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&entity=song&limit=6`
        const res = await fetch(url, {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(7000),
        })
        if (!res.ok) throw new Error('Could not search iTunes right now.')
        const data = (await res.json()) as {
          results?: Array<{
            trackName?: string
            artistName?: string
            collectionName?: string
            artworkUrl100?: string
            previewUrl?: string
            trackViewUrl?: string
          }>
        }
        return (data.results || [])
          .filter((r) => Boolean(r.trackName))
          .map<NoteSong>((r) => ({
            title: (r.trackName || '').slice(0, 140),
            artist: (r.artistName || '').slice(0, 140),
            album: (r.collectionName || '').slice(0, 140),
            cover_url: r.artworkUrl100 ? r.artworkUrl100.replace('100x100bb', '300x300bb') : null,
            preview_url: r.previewUrl || null,
            link_url: r.trackViewUrl || null,
            youtube_id: null,
          }))
      }
      const res = await api.searchSongs(q, songSource)
      if (res.message) setSongSearchNote(res.message)
      else if (res.source === 'youtube' && !res.youtube_configured) {
        setSongSearchNote('Add YOUTUBE_API_KEY in .dev.vars (local) / Cloudflare secret (prod) for full-song search.')
      }
      return res.items || []
    }

    runSearch()
      .then((items) => {
        if (!active) return
        setSongResults(items)
        if (items.length === 0 && songSource === 'itunes') {
          setSongSearchNote('No songs found on iTunes for that search.')
        }
      })
      .catch((err) => {
        if (!active) return
        setSongResults([])
        setSongSearchNote(err instanceof Error ? err.message : 'Could not search songs right now.')
      })
      .finally(() => {
        if (active) setSearchingSongs(false)
      })
    return () => {
      active = false
    }
  }, [debouncedSongQuery, songSource, open])

  useEffect(() => {
    return () => {
      audioRef.current?.pause()
    }
  }, [])

  useEffect(() => {
    if (!open) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prevOverflow
    }
  }, [open])

  useEffect(() => {
    const urls = newFiles.map((f) => URL.createObjectURL(f))
    setPreviewUrls(urls)
    return () => {
      for (const u of urls) URL.revokeObjectURL(u)
    }
  }, [newFiles])

  if (!open) return null

  const totalImages = existingImages.length + newFiles.length

  const handleFilesAdded = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return
    const picked = Array.from(fileList)
    const remaining = 10 - totalImages
    if (remaining <= 0) {
      setError('You can attach up to 10 images per sticky note.')
      return
    }
    const accepted: File[] = []
    for (const f of picked.slice(0, remaining)) {
      if (f.size > 4 * 1024 * 1024) {
        setError(`"${f.name}" exceeds the 4 MB per-image limit.`)
        return
      }
      if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(f.type)) {
        setError(`"${f.name}" is not a supported image (JPEG, PNG, WebP, or GIF).`)
        return
      }
      accepted.push(f)
    }
    setError(null)
    setNewFiles((prev) => [...prev, ...accepted])
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const removeExisting = async (img: NoteImageItem) => {
    if (!initial || !onRemoveExistingImage) return
    setRemovingId(img.id)
    try {
      await onRemoveExistingImage(initial.id, img.id)
      setExistingImages((prev) => prev.filter((i) => i.id !== img.id))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove image.')
    } finally {
      setRemovingId(null)
    }
  }

  const submit = async (publishNow: boolean) => {
    if (!title.trim()) {
      setError('Please add a heading for your sticky note.')
      return
    }
    if (!content.trim()) {
      setError('Write down your thought before saving.')
      return
    }
    audioRef.current?.pause()
    setPreviewPlaying(false)
    setError(null)
    const hasTrim = Boolean(song && (song.youtube_id || song.preview_url) && (clipStart > 0 || clipEnd < clipDuration))
    const songPayload: NoteSong | null = song
      ? {
          ...song,
          start_sec: hasTrim ? Math.round(clipStart * 10) / 10 : null,
          end_sec: hasTrim ? Math.round(clipEnd * 10) / 10 : null,
        }
      : null
    ytRef.current?.pause()
    await onSave({
      title: title.trim(),
      content: content.trim(),
      note_color: noteColor,
      week_label: mode === 'weekly_thought' ? weekLabel.trim() || undefined : undefined,
      publishNow,
      newFiles,
      song: songPayload,
      completely_anonymous: completelyAnonymous,
      tagged_usernames: taggedUsernames,
    })
  }

  const ensureAudio = (previewUrl: string) => {
    if (!audioRef.current || audioRef.current.src !== previewUrl) {
      audioRef.current?.pause()
      const audio = new Audio(previewUrl)
      audio.onloadedmetadata = () => {
        if (Number.isFinite(audio.duration) && audio.duration > 1) {
          const d = Math.round(audio.duration * 10) / 10
          setClipDuration(d)
          setClipEnd((prev) => (prev > d || prev === 30 ? d : prev))
        }
      }
      audio.ontimeupdate = () => {
        setPlayheadSec(audio.currentTime)
        if (audio.currentTime >= clipEndRef.current) {
          audio.currentTime = clipStartRef.current
        }
      }
      audio.onended = () => setPreviewPlaying(false)
      audioRef.current = audio
    }
    return audioRef.current
  }

  const toggleSongPreview = () => {
    if (song?.youtube_id) {
      if (previewPlaying) {
        ytRef.current?.pause()
        setPreviewPlaying(false)
      } else {
        ytRef.current?.play()
        setPreviewPlaying(true)
      }
      return
    }
    if (!song?.preview_url) return
    const audio = ensureAudio(song.preview_url)
    if (previewPlaying) {
      audio.pause()
      setPreviewPlaying(false)
    } else {
      if (audio.currentTime < clipStartRef.current || audio.currentTime >= clipEndRef.current - 0.1) {
        audio.currentTime = clipStartRef.current
      }
      void audio.play().then(() => setPreviewPlaying(true)).catch(() => setPreviewPlaying(false))
    }
  }

  const handleClipStartChange = (val: number) => {
    const nextStart = Math.min(Math.max(0, val), Math.max(0, clipEnd - 1))
    setClipStart(nextStart)
    setPlayheadSec(nextStart)
    if (song?.youtube_id) {
      ytRef.current?.seekTo(nextStart)
    } else if (song?.preview_url && audioRef.current && audioRef.current.src === song.preview_url) {
      audioRef.current.currentTime = nextStart
    }
  }

  const handleClipEndChange = (val: number) => {
    const nextEnd = Math.max(Math.min(clipDuration, val), Math.min(clipDuration, clipStart + 1))
    setClipEnd(nextEnd)
    if (song?.youtube_id) {
      if (playheadSec >= nextEnd) ytRef.current?.seekTo(clipStart)
    } else if (song?.preview_url && audioRef.current && audioRef.current.src === song.preview_url) {
      if (audioRef.current.currentTime >= nextEnd) {
        audioRef.current.currentTime = clipStart
      }
    }
  }

  const applyClipPreset = (lenSec: number | 'full') => {
    if (lenSec === 'full') {
      setClipStart(0)
      setClipEnd(clipDuration)
      setPlayheadSec(0)
      if (song?.youtube_id) ytRef.current?.seekTo(0)
      else if (audioRef.current) audioRef.current.currentTime = 0
      return
    }
    const maxStart = Math.max(0, clipDuration - lenSec)
    const nextStart = Math.min(clipStart, maxStart)
    const nextEnd = Math.min(clipDuration, nextStart + lenSec)
    setClipStart(nextStart)
    setClipEnd(nextEnd)
    setPlayheadSec(nextStart)
    if (song?.youtube_id) ytRef.current?.seekTo(nextStart)
    else if (audioRef.current) audioRef.current.currentTime = nextStart
  }

  const attachManualSong = () => {
    if (!manualTitle.trim()) {
      setError('Enter a song title before attaching.')
      return
    }
    setError(null)
    setSong({
      title: manualTitle.trim(),
      artist: manualArtist.trim(),
      link_url: manualLink.trim().startsWith('https://') ? manualLink.trim() : null,
      cover_url: null,
      preview_url: null,
    })
    setManualSongOpen(false)
    setManualTitle('')
    setManualArtist('')
    setManualLink('')
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[70] h-[100dvh] w-screen flex items-center justify-center p-3 sm:p-4 bg-[#0B2559]/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={initial ? 'Edit sticky note' : 'New sticky note'}
    >
      <div
        style={{ backgroundColor: noteColor }}
        className="animate-dd-paper w-full max-w-xl rounded-xl border-2 border-[#0B2559] p-5 sm:p-7 shadow-[10px_10px_0px_rgba(11,37,89,0.35)] max-h-[92dvh] overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#0B2559]/75">
              {mode === 'weekly_thought' ? 'Weekly Thought Sticky Pad' : 'Opinion Sticky Note'}
            </p>
            <h2 className="font-hand text-4xl font-bold text-[#111827] leading-none mt-1">
              {initial ? 'Edit your note' : 'Write a new note'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg border-2 border-[#0B2559] bg-white/80 p-1.5 hover:bg-white cursor-pointer"
          >
            <X className="w-5 h-5 text-[#111827]" />
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <label htmlFor="sticky-title" className="block text-sm font-bold text-[#111827] mb-1">
              Heading
            </label>
            <input
              id="sticky-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={140}
              placeholder={
                mode === 'weekly_thought'
                  ? 'A thought from this week...'
                  : 'Say what you really think...'
              }
              className="dd-input font-semibold"
              autoFocus
            />
          </div>

          {mode === 'weekly_thought' && (
            <div>
              <label htmlFor="sticky-week" className="block text-sm font-bold text-[#111827] mb-1">
                Week label <span className="font-normal text-[#374151]">(optional)</span>
              </label>
              <input
                id="sticky-week"
                type="text"
                value={weekLabel}
                onChange={(e) => setWeekLabel(e.target.value)}
                maxLength={40}
                placeholder="e.g. Week 51, 2026"
                className="dd-input"
              />
            </div>
          )}

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
              <label htmlFor="sticky-content" className="block text-sm font-bold text-[#111827]">
                Your thought
              </label>
              {friends.length > 0 || tagPickerOpen ? (
                <button
                  type="button"
                  onClick={() => {
                    setTagPickerOpen((v) => !v)
                    setTagSearch('')
                  }}
                  className="inline-flex items-center gap-1 rounded-full border border-[#0B2559]/40 bg-white/85 hover:bg-[#E0F2FE] px-2.5 py-0.5 text-[11px] font-bold text-[#1562D8] cursor-pointer"
                >
                  <AtSign className="w-3 h-3" />
                  {tagPickerOpen ? 'Close tags' : 'Tag friends'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setTagPickerOpen(true)}
                  className="inline-flex items-center gap-1 rounded-full border border-[#0B2559]/40 bg-white/85 hover:bg-[#E0F2FE] px-2.5 py-0.5 text-[11px] font-bold text-[#1562D8] cursor-pointer"
                >
                  <AtSign className="w-3 h-3" /> Tag friends
                </button>
              )}
            </div>
            <textarea
              ref={textareaRef}
              id="sticky-content"
              rows={5}
              value={content}
              onChange={(e) => {
                const val = e.target.value
                setContent(val)
                const caret = e.target.selectionStart ?? val.length
                const before = val.slice(0, caret)
                const match = before.match(/(?:^|[^a-zA-Z0-9_])@([a-z0-9_]*)$/i)
                setMentionQuery(match ? match[1].toLowerCase() : null)
              }}
              onClick={(e) => {
                const el = e.currentTarget
                const before = el.value.slice(0, el.selectionStart ?? el.value.length)
                const match = before.match(/(?:^|[^a-zA-Z0-9_])@([a-z0-9_]*)$/i)
                setMentionQuery(match ? match[1].toLowerCase() : null)
              }}
              maxLength={5000}
              placeholder="Write freely — type @ and 2–3 letters to pick a friend. Nothing is published unless you choose to publish it."
              className="dd-input resize-y leading-relaxed"
            />

            {/* Inline @mention autocomplete or searchable Tag Friends picker */}
            {(mentionQuery !== null || tagPickerOpen) && (() => {
              const q = (mentionQuery ?? tagSearch.trim().replace(/^@+/, '')).toLowerCase()
              const friendMatches = friends.filter(
                (f) =>
                  !taggedUsernames.includes(f.username.toLowerCase()) &&
                  (!q ||
                    f.username.toLowerCase().includes(q) ||
                    f.display_name.toLowerCase().includes(q)),
              )
              const friendIdSet = new Set(friends.map((f) => f.id))
              const otherMatches =
                q.length >= 2
                  ? userSuggestions.filter(
                      (u) => !friendIdSet.has(u.id) && !taggedUsernames.includes(u.username.toLowerCase()),
                    )
                  : []

              const selectFriend = (f: { username: string }) => {
                const uname = f.username.toLowerCase()
                setTaggedUsernames((prev) =>
                  prev.includes(uname) || prev.length >= 10 ? prev : [...prev, uname],
                )
                if (mentionQuery !== null) {
                  const caret = textareaRef.current?.selectionStart ?? content.length
                  const before = content.slice(0, caret)
                  const after = content.slice(caret)
                  const replaced = before.replace(/@[a-z0-9_]*$/i, `@${f.username} `)
                  setContent(replaced + after)
                  setMentionQuery(null)
                } else if (!content.toLowerCase().includes(`@${uname}`)) {
                  setContent((prev) =>
                    prev && !/\s$/.test(prev)
                      ? `${prev} @${f.username} `
                      : `${prev}@${f.username} `,
                  )
                }
                setTagSearch('')
                setTagPickerOpen(false)
              }

              return (
                <div className="mt-1.5 rounded-lg border-2 border-[#0B2559]/35 bg-white shadow-sm overflow-hidden">
                  {tagPickerOpen && mentionQuery === null && (
                    <div className="p-2 border-b border-[#111827]/10 bg-[#F9FAFB]">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-[#4B5563] absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={tagSearch}
                          onChange={(e) => setTagSearch(e.target.value)}
                          placeholder="Type 2–3 letters of a username or name..."
                          className="dd-input pl-8 py-1.5 text-xs"
                          autoFocus
                        />
                      </div>
                    </div>
                  )}

                  {friendMatches.length === 0 && otherMatches.length === 0 ? (
                    <p className="px-3 py-2.5 text-xs text-[#4B5563]">
                      {friends.length === 0 && q.length < 2
                        ? 'Type 2–3 letters to look up users, or accept a friend first to tag them.'
                        : 'No matching friends found.'}
                    </p>
                  ) : (
                    <ul className="max-h-44 overflow-y-auto divide-y divide-[#111827]/10">
                      {friendMatches.slice(0, 6).map((f) => (
                        <li key={f.id}>
                          <button
                            type="button"
                            onClick={() => selectFriend(f)}
                            className="w-full px-3 py-2 flex items-center justify-between gap-2 hover:bg-[#E0F2FE] text-left cursor-pointer"
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              {f.avatar_url ? (
                                <img
                                  src={f.avatar_url}
                                  alt={`@${f.username}`}
                                  className="w-7 h-7 rounded-full object-cover border border-[#0B2559]/40 shrink-0"
                                />
                              ) : (
                                <span className="w-7 h-7 rounded-full bg-[#227DFF] text-[#F7FE53] border border-[#0B2559]/40 flex items-center justify-center font-hand text-lg font-bold shrink-0">
                                  {f.display_name.charAt(0).toUpperCase()}
                                </span>
                              )}
                              <span className="min-w-0">
                                <span className="block text-xs font-bold text-[#111827] truncate">
                                  @{f.username}
                                </span>
                                <span className="block text-[10px] text-[#4B5563] truncate">
                                  {f.display_name} · Friend
                                </span>
                              </span>
                            </span>
                            <span className="text-[11px] font-bold text-[#1562D8] shrink-0">Tag</span>
                          </button>
                        </li>
                      ))}

                      {otherMatches.slice(0, 4).map((u) => (
                        <li key={u.id} className="bg-[#F9FAFB]/70">
                          <div className="w-full px-3 py-2 flex items-center justify-between gap-2">
                            <span className="flex items-center gap-2 min-w-0 opacity-80">
                              {u.avatar_url ? (
                                <img
                                  src={u.avatar_url}
                                  alt={`@${u.username}`}
                                  className="w-7 h-7 rounded-full object-cover border border-[#0B2559]/30 shrink-0"
                                />
                              ) : (
                                <span className="w-7 h-7 rounded-full bg-[#E5E7EB] text-[#374151] border border-[#0B2559]/25 flex items-center justify-center font-hand text-lg font-bold shrink-0">
                                  {u.display_name.charAt(0).toUpperCase()}
                                </span>
                              )}
                              <span className="min-w-0">
                                <span className="block text-xs font-bold text-[#374151] truncate">
                                  @{u.username}
                                </span>
                                <span className="block text-[10px] text-[#6B7280] truncate">
                                  {u.display_name}
                                </span>
                              </span>
                            </span>
                            <span className="text-[10px] font-semibold text-[#6B7280] shrink-0">
                              Add friend to tag
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )
            })()}

            {taggedUsernames.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold text-[#0B2559]">Tagged:</span>
                {taggedUsernames.map((uname) => (
                  <span
                    key={uname}
                    className="inline-flex items-center gap-1 rounded-full bg-[#227DFF] text-white border border-[#0B2559] px-2.5 py-0.5 text-[11px] font-bold"
                  >
                    @{uname}
                    <button
                      type="button"
                      onClick={() =>
                        setTaggedUsernames((prev) => prev.filter((x) => x !== uname))
                      }
                      aria-label={`Remove tag @${uname}`}
                      className="hover:text-[#F7FE53] cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
                <span className="text-[10px] text-[#374151]">
                  (Mutuals & tagged see @name; others see Anonymous)
                </span>
              </div>
            )}
          </div>

          {/* Multiple Image Attachments */}
          <div className="rounded-lg bg-white/75 border-2 border-dashed border-[#0B2559]/45 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-[#0B2559]">
                  Attachments <span className="font-normal normal-case">({totalImages}/10 optional)</span>
                </p>
                <p className="text-[11px] text-[#374151]">
                  JPEG, PNG, WebP, or GIF · up to 4 MB each
                </p>
              </div>
              <label
                className={`inline-flex items-center gap-1.5 rounded-lg border-2 border-[#0B2559] bg-[#F7FE53] hover:bg-[#fbfd7f] px-3 py-1.5 text-xs font-bold text-[#111827] cursor-pointer ${
                  totalImages >= 10 ? 'opacity-50 pointer-events-none' : ''
                }`}
              >
                <ImagePlus className="w-3.5 h-3.5" /> Add photos
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  multiple
                  className="hidden"
                  onChange={(e) => handleFilesAdded(e.target.files)}
                />
              </label>
            </div>

            {(existingImages.length > 0 || newFiles.length > 0) && (
              <div className="grid grid-cols-4 sm:grid-cols-5 gap-1.5 sm:gap-2">
                {existingImages.map((img) => (
                  <div
                    key={img.id}
                    className="relative group aspect-square rounded-md overflow-hidden border-2 border-[#0B2559]/40 bg-white"
                  >
                    <img
                      src={img.url}
                      alt={img.original_filename || 'Attached photo'}
                      className="w-full h-full object-cover"
                    />
                    {onRemoveExistingImage && (
                      <button
                        type="button"
                        disabled={removingId === img.id}
                        onClick={() => void removeExisting(img)}
                        aria-label="Remove attached photo"
                        className="absolute top-1 right-1 rounded-full bg-[#DC2626] text-white p-1 border border-white cursor-pointer hover:bg-[#B91C1C]"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}
                {newFiles.map((file, idx) => (
                  <div
                    key={`${file.name}-${idx}`}
                    className="relative aspect-square rounded-md overflow-hidden border-2 border-[#227DFF] bg-white"
                    title={`${file.name} (${formatBytes(file.size)})`}
                  >
                    {previewUrls[idx] && (
                      <img
                        src={previewUrls[idx]}
                        alt={file.name}
                        className="w-full h-full object-cover"
                      />
                    )}
                    <span className="absolute bottom-0 inset-x-0 bg-[#227DFF]/90 text-white text-[9px] font-bold text-center py-0.5">
                      New
                    </span>
                    <button
                      type="button"
                      onClick={() => setNewFiles((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label="Remove queued photo"
                      className="absolute top-1 right-1 rounded-full bg-[#111827] text-white p-1 border border-white cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Instagram-style Song Attachment */}
          <div className="rounded-lg bg-white/75 border-2 border-[#0B2559]/30 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-wide text-[#0B2559] flex items-center gap-1.5">
                <Music2 className="w-3.5 h-3.5 text-[#227DFF]" /> Attach a song{' '}
                <span className="font-normal normal-case text-[#4B5563]">(optional)</span>
              </p>
              {!song && (
                <button
                  type="button"
                  onClick={() => setManualSongOpen((v) => !v)}
                  className="text-[11px] font-bold text-[#1562D8] hover:underline cursor-pointer"
                >
                  {manualSongOpen ? 'Search songs instead' : 'Or paste link manually'}
                </button>
              )}
            </div>

            {song ? (
              <div className="rounded-lg bg-[#111827] text-white p-2.5 border border-[#0B2559] space-y-2.5">
                <div className="flex items-center gap-3">
                  {song.cover_url ? (
                    <img
                      src={song.cover_url}
                      alt={song.title}
                      className="w-11 h-11 rounded-md object-cover shrink-0"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-md bg-[#227DFF] flex items-center justify-center shrink-0">
                      <Music2 className="w-5 h-5 text-[#F7FE53]" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold truncate">{song.title}</p>
                    <p className="text-xs text-white/75 truncate">{song.artist || 'Unknown artist'}</p>
                  </div>
                  {(song.youtube_id || song.preview_url) && (
                    <button
                      type="button"
                      onClick={toggleSongPreview}
                      aria-label={previewPlaying ? 'Pause preview' : 'Play selected clip'}
                      className="w-8 h-8 rounded-full bg-[#F7FE53] text-[#111827] flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      {previewPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      audioRef.current?.pause()
                      ytRef.current?.pause()
                      setPreviewPlaying(false)
                      setClipDuration(30)
                      setClipStart(0)
                      setClipEnd(30)
                      setPlayheadSec(0)
                      setSong(null)
                    }}
                    aria-label="Remove song"
                    className="p-1 text-white/70 hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {song.youtube_id && (
                  <YouTubeClipPlayer
                    ref={ytRef}
                    videoId={song.youtube_id}
                    startSec={clipStart}
                    endSec={clipEnd}
                    loop
                    onDuration={(dur) => {
                      setClipDuration(dur)
                      setClipEnd((prev) => (prev > dur ? dur : prev))
                    }}
                    onTime={(t) => setPlayheadSec(t)}
                    onPlayingChange={(playing) => setPreviewPlaying(playing)}
                  />
                )}

                {(song.youtube_id || song.preview_url) && (
                  <div className="rounded-md bg-white/5 border border-white/10 px-2.5 pt-2 pb-2.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="font-bold text-[#F7FE53]">
                        Selected part: {fmtSec(clipStart)} – {fmtSec(clipEnd)} ({Math.max(1, Math.round(clipEnd - clipStart))}s)
                      </span>
                      <div className="flex items-center gap-1">
                        {[
                          { label: '15s', val: 15 as const },
                          { label: '30s', val: 30 as const },
                          { label: song.youtube_id ? 'Full' : '30s Max', val: 'full' as const },
                        ]
                          .filter((p) => (p.val === 30 && !song.youtube_id ? false : true))
                          .map((p) => {
                            const targetLen = p.val === 'full' ? clipDuration : Math.min(p.val, clipDuration)
                            const isActive = Math.abs(clipEnd - clipStart - targetLen) < 0.8
                            return (
                              <button
                                key={p.label}
                                type="button"
                                onClick={() => applyClipPreset(p.val)}
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border cursor-pointer transition-colors ${
                                  isActive
                                    ? 'bg-[#F7FE53] text-[#111827] border-[#F7FE53]'
                                    : 'bg-white/10 text-white/80 border-white/20 hover:bg-white/20'
                                }`}
                              >
                                {p.label}
                              </button>
                            )
                          })}
                      </div>
                    </div>

                    {/* Visual waveform bar showing selected window & live playhead */}
                    <div className="relative h-8 flex items-center gap-[3px] px-1 rounded bg-black/30 overflow-hidden select-none">
                      {WAVE_BARS.map((h, i) => {
                        const barSec = (i / Math.max(WAVE_BARS.length - 1, 1)) * clipDuration
                        const inRange = barSec >= clipStart && barSec <= clipEnd
                        return (
                          <span
                            key={i}
                            style={{ height: `${h}%` }}
                            className={`flex-1 rounded-full transition-colors ${
                              inRange ? 'bg-[#F7FE53]' : 'bg-white/20'
                            }`}
                          />
                        )
                      })}
                      <span
                        aria-hidden="true"
                        style={{
                          left: `${Math.min(100, Math.max(0, (playheadSec / Math.max(clipDuration, 1)) * 100))}%`,
                        }}
                        className="absolute inset-y-0 w-0.5 bg-white shadow-[0_0_6px_#fff] pointer-events-none"
                      />
                    </div>

                    {/* Start & End selectors */}
                    <div className="grid grid-cols-2 gap-3 pt-0.5">
                      <label className="space-y-1">
                        <span className="flex items-center justify-between text-[10px] font-semibold text-white/75 uppercase tracking-wide">
                          <span>Start</span>
                          <span className="text-[#F7FE53]">{fmtSec(clipStart)}</span>
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={Math.max(0, clipDuration - 1)}
                          step={song.youtube_id ? 1 : 0.5}
                          value={clipStart}
                          onChange={(e) => handleClipStartChange(Number(e.target.value))}
                          className="w-full h-1.5 rounded-lg appearance-none bg-white/20 accent-[#F7FE53] cursor-pointer"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="flex items-center justify-between text-[10px] font-semibold text-white/75 uppercase tracking-wide">
                          <span>End</span>
                          <span className="text-[#F7FE53]">{fmtSec(clipEnd)}</span>
                        </span>
                        <input
                          type="range"
                          min={Math.min(clipDuration, 1)}
                          max={clipDuration}
                          step={song.youtube_id ? 1 : 0.5}
                          value={clipEnd}
                          onChange={(e) => handleClipEndChange(Number(e.target.value))}
                          className="w-full h-1.5 rounded-lg appearance-none bg-white/20 accent-[#F7FE53] cursor-pointer"
                        />
                      </label>
                    </div>
                  </div>
                )}
              </div>
            ) : manualSongOpen ? (
              <div className="space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={manualTitle}
                    onChange={(e) => setManualTitle(e.target.value)}
                    placeholder="Song title"
                    maxLength={140}
                    className="dd-input text-sm py-1.5"
                  />
                  <input
                    type="text"
                    value={manualArtist}
                    onChange={(e) => setManualArtist(e.target.value)}
                    placeholder="Artist name"
                    maxLength={140}
                    className="dd-input text-sm py-1.5"
                  />
                </div>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={manualLink}
                    onChange={(e) => setManualLink(e.target.value)}
                    placeholder="Spotify / Apple Music / YouTube URL (https://...)"
                    className="dd-input text-xs py-1.5 flex-1"
                  />
                  <button
                    type="button"
                    onClick={attachManualSong}
                    className="dd-btn-primary text-xs py-1.5 px-3 shrink-0"
                  >
                    Attach
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSongSource('youtube')}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer transition-colors ${
                      songSource === 'youtube'
                        ? 'bg-[#0B2559] text-[#F7FE53] border-[#0B2559]'
                        : 'bg-white text-[#374151] border-[#0B2559]/25 hover:bg-[#E0F2FE]'
                    }`}
                  >
                    Full song (YouTube)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSongSource('itunes')}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer transition-colors ${
                      songSource === 'itunes'
                        ? 'bg-[#0B2559] text-[#F7FE53] border-[#0B2559]'
                        : 'bg-white text-[#374151] border-[#0B2559]/25 hover:bg-[#E0F2FE]'
                    }`}
                  >
                    30s preview (iTunes)
                  </button>
                </div>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#4B5563] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={songQuery}
                    onChange={(e) => setSongQuery(e.target.value)}
                    placeholder={
                      songSource === 'youtube'
                        ? 'Search any full song (e.g. Ashke)...'
                        : 'Search a song or artist (e.g. Night Changes)...'
                    }
                    className="dd-input pl-8 py-1.5 text-sm"
                  />
                  {searchingSongs && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#227DFF] absolute right-3 top-1/2 -translate-y-1/2" />
                  )}
                </div>
                {songSearchNote && (
                  <p className="text-[11px] font-medium text-[#92400E] bg-[#FEF3C7] border border-[#D97706]/40 rounded-md px-2.5 py-1.5">
                    {songSearchNote}
                  </p>
                )}
                {songResults.length > 0 && (
                  <ul className="max-h-44 overflow-y-auto rounded-lg border border-[#0B2559]/25 bg-white divide-y divide-[#111827]/10">
                    {songResults.map((track, idx) => (
                      <li key={`${track.youtube_id || track.title}-${track.artist}-${idx}`}>
                        <button
                          type="button"
                          onClick={() => {
                            audioRef.current?.pause()
                            ytRef.current?.pause()
                            setPreviewPlaying(false)
                            const isYt = Boolean(track.youtube_id)
                            setClipDuration(isYt ? 180 : 30)
                            setClipStart(0)
                            setClipEnd(isYt ? 15 : 30)
                            setPlayheadSec(0)
                            setSong(track)
                            setSongQuery('')
                            setSongResults([])
                            setSongSearchNote(null)
                          }}
                          className="w-full px-2.5 py-2 flex items-center gap-2.5 hover:bg-[#E0F2FE] text-left cursor-pointer"
                        >
                          {track.cover_url ? (
                            <img
                              src={track.cover_url}
                              alt={track.title}
                              className="w-9 h-9 rounded object-cover shrink-0"
                            />
                          ) : (
                            <Music2 className="w-5 h-5 text-[#227DFF] shrink-0" />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-[#111827] truncate">{track.title}</p>
                            <p className="text-[11px] text-[#4B5563] truncate">{track.artist}</p>
                          </div>
                          <span className="text-[11px] font-bold text-[#1562D8] shrink-0">Add</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-[#0B2559] mb-2">
              Sticky note paper
            </p>
            <div className="flex flex-wrap gap-2">
              {NOTE_COLORS.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  title={c.label}
                  aria-label={c.label}
                  onClick={() => setNoteColor(c.hex)}
                  style={{ backgroundColor: c.hex }}
                  className={`w-8 h-8 rounded-md border-2 cursor-pointer transition-transform ${
                    noteColor.toUpperCase() === c.hex
                      ? 'border-[#0B2559] scale-110 shadow-[2px_2px_0px_#0B2559]'
                      : 'border-[#0B2559]/40 hover:scale-105'
                  }`}
                />
              ))}
            </div>
          </div>

          {/* Completely Anonymous toggle (hides username & avatar even from accepted friends) */}
          <label
            className={`flex items-start gap-3 rounded-lg border-2 p-3.5 cursor-pointer transition-colors ${
              completelyAnonymous
                ? 'bg-[#0B2559] border-[#0B2559] text-white'
                : 'bg-white/85 border-[#0B2559]/35 text-[#111827] hover:bg-white'
            }`}
          >
            <input
              type="checkbox"
              checked={completelyAnonymous}
              onChange={(e) => setCompletelyAnonymous(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[#F7FE53] shrink-0"
            />
            <div className="min-w-0">
              <p
                className={`text-sm font-bold flex items-center gap-1.5 ${
                  completelyAnonymous ? 'text-[#F7FE53]' : 'text-[#0B2559]'
                }`}
              >
                <EyeOff className="w-4 h-4 shrink-0" /> Post completely Anonymous
              </p>
              <p
                className={`text-xs mt-0.5 leading-relaxed ${
                  completelyAnonymous ? 'text-white/90' : 'text-[#374151]'
                }`}
              >
                Even your accepted friends won’t see your username, display name, or profile photo
                on this note — enforced by the backend API.
              </p>
            </div>
          </label>

          <div className="rounded-lg bg-white/70 border border-[#0B2559]/25 p-3 text-xs text-[#1F2937] leading-relaxed">
            {completelyAnonymous ? (
              <>
                <strong>Completely Anonymous mode is ON:</strong> When published, everyone —
                including your accepted friends — sees <strong>Anonymous</strong> with no profile
                photo or username. Avoid attaching photos that reveal your identity.
              </>
            ) : (
              <>
                <strong>Privacy reminder:</strong> Published notes appear on the Opinion Wall.
                Accepted friends can see your username and profile photo; everyone else sees{' '}
                <strong>Anonymous</strong> (enforced by the backend API). Avoid attaching photos
                that reveal your identity if you want to stay anonymous.
              </>
            )}
          </div>

          {error && (
            <p className="text-sm font-bold text-[#991B1B] bg-[#FEE2E2] border border-[#991B1B] rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="dd-btn-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void submit(false)}
              className="dd-btn-yellow"
            >
              <Lock className="w-4 h-4" />
              {saving ? 'Saving...' : initial?.status === 'published' ? 'Save edits' : 'Save private draft'}
            </button>
            {initial?.status !== 'published' && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void submit(true)}
                className="dd-btn-primary"
              >
                <Globe className="w-4 h-4" />
                Save & Publish
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
