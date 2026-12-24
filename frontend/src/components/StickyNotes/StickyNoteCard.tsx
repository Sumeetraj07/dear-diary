import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Ban,
  ChevronLeft,
  ChevronRight,
  Edit3,
  ExternalLink,
  EyeOff,
  Flag,
  Globe,
  Heart,
  Instagram,
  Lightbulb,
  Lock,
  Music2,
  Pause,
  Play,
  Share2,
  Sparkles,
  Trash2,
  Undo2,
  UserCheck,
  ShieldAlert,
  X,
} from 'lucide-react'
import type { OpinionItem, ReactionType } from '../../types'
import { formatRelativeTime } from '../../utils/dates'
import { StatusBadge } from '../Decorative/StatusBadge'
import { YouTubeClipPlayer, type YouTubeClipPlayerHandle } from './YouTubeClipPlayer'

interface StickyNoteCardProps {
  item: OpinionItem
  showAuthor?: boolean
  onEdit?: (item: OpinionItem) => void
  onPublish?: (item: OpinionItem) => void
  onUnpublish?: (item: OpinionItem) => void
  onShare?: (item: OpinionItem) => void
  onShareStory?: (item: OpinionItem) => void
  onDelete?: (item: OpinionItem) => void
  onReact?: (item: OpinionItem, reaction: ReactionType) => void
  onReport?: (item: OpinionItem) => void
  onBlockAuthor?: (item: OpinionItem) => void
  rotationClass?: string
}

const REACTION_META: Array<{ key: ReactionType; label: string; icon: typeof Heart }> = [
  { key: 'resonate', label: 'Resonates', icon: Sparkles },
  { key: 'insightful', label: 'Insightful', icon: Lightbulb },
  { key: 'heart', label: 'Felt this', icon: Heart },
]

function fmtSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  return `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, '0')}`
}

export function StickyNoteCard({
  item,
  showAuthor = true,
  onEdit,
  onPublish,
  onUnpublish,
  onShare,
  onShareStory,
  onDelete,
  onReact,
  onReport,
  onBlockAuthor,
  rotationClass = '',
}: StickyNoteCardProps) {
  const isAnon = item.author_status === 'anonymous'
  const images = item.images || []
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null)
  const [songPlaying, setSongPlaying] = useState(false)
  const [ytExpanded, setYtExpanded] = useState(false)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const ytRef = useRef<YouTubeClipPlayerHandle | null>(null)

  useEffect(() => {
    return () => {
      audioRef.current?.pause()
      ytRef.current?.pause()
    }
  }, [])

  useEffect(() => {
    if (lightboxIdx === null) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prevOverflow
    }
  }, [lightboxIdx])

  const toggleSong = () => {
    if (item.song?.youtube_id) {
      if (!ytExpanded) {
        setYtExpanded(true)
        setSongPlaying(true)
        return
      }
      if (songPlaying) {
        ytRef.current?.pause()
        setSongPlaying(false)
      } else {
        ytRef.current?.play()
        setSongPlaying(true)
      }
      return
    }
    const previewUrl = item.song?.preview_url
    if (!previewUrl) return
    const clipStart = item.song?.start_sec ?? 0
    const clipEnd = item.song?.end_sec ?? null
    if (!audioRef.current || audioRef.current.src !== previewUrl) {
      audioRef.current?.pause()
      const audio = new Audio(previewUrl)
      audio.onended = () => setSongPlaying(false)
      audioRef.current = audio
    }
    const audio = audioRef.current
    audio.ontimeupdate = () => {
      if (clipEnd !== null && audio.currentTime >= clipEnd) {
        audio.pause()
        audio.currentTime = clipStart
        setSongPlaying(false)
      }
    }
    if (songPlaying) {
      audio.pause()
      setSongPlaying(false)
    } else {
      if (audio.currentTime < clipStart || (clipEnd !== null && audio.currentTime >= clipEnd - 0.1)) {
        audio.currentTime = clipStart
      }
      void audio.play().then(() => setSongPlaying(true)).catch(() => setSongPlaying(false))
    }
  }

  return (
    <>
      <article
        style={{ backgroundColor: item.note_color || '#B8FFF7' }}
        className={`relative rounded-[6px] border-2 border-[#0B2559] p-5 shadow-[5px_5px_0px_rgba(11,37,89,0.22)] transition-transform duration-200 hover:-translate-y-1 flex flex-col justify-between min-h-[230px] ${rotationClass}`}
      >
        {/* Subtle tape accent */}
        <div
          aria-hidden="true"
          className="w-16 h-4 bg-[#FAF98A]/85 border border-[#0B2559]/25 rounded-[2px] absolute -top-2.5 left-1/2 -translate-x-1/2 -rotate-1"
        />

        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <StatusBadge
              status={item.status}
              visibility={item.visibility}
              shareCount={item.share_count || 0}
            />
            {item.is_owner && item.completely_anonymous && (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#111827] bg-white/75 px-2 py-0.5 rounded-full border border-[#0B2559]/35">
                <EyeOff className="w-3 h-3" /> Completely Anonymous
              </span>
            )}
            {item.week_label && (
              <span className="text-[11px] font-bold uppercase tracking-wide text-[#0B2559]/80 bg-white/60 px-2 py-0.5 rounded-full border border-[#0B2559]/20">
                {item.week_label}
              </span>
            )}
          </div>

          <h3 className="font-hand text-[1.75rem] leading-tight font-bold text-[#111827] mb-2 break-words">
            {item.title}
          </h3>
          <p className="text-sm text-[#1F2937] whitespace-pre-wrap break-words leading-relaxed">
            {item.content}
          </p>

          {/* Tagged friends (masked server-side as Anonymous for non-mutual viewers) */}
          {item.tagged_users && item.tagged_users.length > 0 && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wide text-[#0B2559]/75">
                Tagged:
              </span>
              {item.tagged_users.map((tag, idx) =>
                tag.is_anonymous || !tag.username ? (
                  <span
                    key={`anon-${idx}`}
                    className="inline-flex items-center gap-1 rounded-full bg-white/70 border border-[#0B2559]/25 px-2 py-0.5 text-[11px] font-bold text-[#4B5563]"
                  >
                    <ShieldAlert className="w-3 h-3" /> Anonymous
                  </span>
                ) : (
                  <span
                    key={tag.username}
                    className="inline-flex items-center gap-1 rounded-full bg-[#227DFF]/15 border border-[#0B2559]/30 px-2 py-0.5 text-[11px] font-bold text-[#0B2559]"
                  >
                    {tag.avatar_url && (
                      <img
                        src={tag.avatar_url}
                        alt={`@${tag.username}`}
                        className="w-3.5 h-3.5 rounded-full object-cover"
                      />
                    )}
                    @{tag.username}
                  </span>
                ),
              )}
            </div>
          )}

          {/* Mini Instagram-style Song Sticker */}
          {item.song && (
            <div className="mt-3.5 rounded-lg bg-[#111827] text-white p-2 border border-[#0B2559] shadow-[2px_2px_0px_rgba(11,37,89,0.25)] space-y-2">
              <div className="flex items-center gap-2.5">
                {item.song.cover_url ? (
                  <img
                    src={item.song.cover_url}
                    alt={item.song.title}
                    className="w-10 h-10 rounded-md object-cover shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-md bg-[#227DFF] flex items-center justify-center shrink-0">
                    <Music2 className="w-5 h-5 text-[#F7FE53]" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold truncate leading-tight">{item.song.title}</p>
                  <p className="text-[11px] text-white/75 truncate leading-tight mt-0.5">
                    {item.song.artist || 'Music'}
                    {(item.song.youtube_id || item.song.preview_url) &&
                      (item.song.start_sec != null || item.song.end_sec != null) && (
                        <span className="ml-1.5 text-[#F7FE53]/90 font-semibold">
                          · {fmtSec(item.song.start_sec ?? 0)}
                          {item.song.end_sec != null ? `–${fmtSec(item.song.end_sec)}` : ''}
                        </span>
                      )}
                  </p>
                </div>
                {(item.song.youtube_id || item.song.preview_url) && (
                  <button
                    type="button"
                    onClick={toggleSong}
                    aria-label={songPlaying ? 'Pause song clip' : 'Play selected song clip'}
                    className="w-7 h-7 rounded-full bg-[#F7FE53] hover:bg-[#fbfd7f] text-[#111827] flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    {songPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
                  </button>
                )}
                {item.song.link_url && (
                  <a
                    href={item.song.link_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Open ${item.song.title}`}
                    className="p-1 text-white/75 hover:text-[#F7FE53] shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
              {item.song.youtube_id && ytExpanded && (
                <YouTubeClipPlayer
                  ref={ytRef}
                  videoId={item.song.youtube_id}
                  startSec={item.song.start_sec ?? 0}
                  endSec={item.song.end_sec ?? null}
                  autoPlay
                  onPlayingChange={(playing) => setSongPlaying(playing)}
                  onClipEnded={() => setSongPlaying(false)}
                />
              )}
            </div>
          )}

          {/* Attached images */}
          {images.length > 0 && (
            <div
              className={`mt-3 grid gap-1.5 ${
                images.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
              }`}
            >
              {images.slice(0, 4).map((img, idx) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setLightboxIdx(idx)}
                  className={`relative block w-full overflow-hidden rounded-md border border-[#0B2559]/35 bg-white cursor-zoom-in ${
                    images.length === 1
                      ? 'aspect-[4/3] max-h-[240px] sm:max-h-[280px]'
                      : 'aspect-square max-h-[160px] sm:max-h-none'
                  }`}
                >
                  <img
                    src={img.url}
                    alt={img.original_filename || `Attachment ${idx + 1}`}
                    className="w-full h-full object-cover"
                  />
                  {idx === 3 && images.length > 4 && (
                    <span className="absolute inset-0 bg-[#0B2559]/65 text-white font-bold text-lg flex items-center justify-center">
                      +{images.length - 4}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="mt-5 pt-3 border-t border-[#0B2559]/15 space-y-3">
          {/* Author & Timestamp row */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#1F2937]">
            {showAuthor ? (
              <span className="inline-flex items-center gap-1.5">
                {item.author_status === 'you' ? (
                  <>
                    {item.author_avatar_url ? (
                      <img
                        src={item.author_avatar_url}
                        alt={item.author_display}
                        className="w-5 h-5 rounded-full object-cover border border-[#0B2559]/50 shrink-0"
                      />
                    ) : (
                      <UserCheck className="w-3.5 h-3.5 text-[#1562D8]" />
                    )}
                    <span>You ({item.author_display})</span>
                  </>
                ) : item.author_status === 'friend' ? (
                  <>
                    {item.author_avatar_url ? (
                      <img
                        src={item.author_avatar_url}
                        alt={item.author_display}
                        className="w-5 h-5 rounded-full object-cover border border-[#0B2559]/50 shrink-0"
                      />
                    ) : (
                      <UserCheck className="w-3.5 h-3.5 text-[#047857]" />
                    )}
                    <span>{item.author_display} · Friend</span>
                  </>
                ) : isAnon ? (
                  <>
                    <ShieldAlert className="w-3.5 h-3.5 text-[#4B5563]" />
                    <span>Anonymous</span>
                  </>
                ) : (
                  <>
                    {item.author_avatar_url ? (
                      <img
                        src={item.author_avatar_url}
                        alt={item.author_display}
                        className="w-5 h-5 rounded-full object-cover border border-[#0B2559]/50 shrink-0"
                      />
                    ) : (
                      <Lock className="w-3.5 h-3.5 text-[#1562D8]" />
                    )}
                    <span>Shared by {item.author_display}</span>
                  </>
                )}
              </span>
            ) : (
              <span />
            )}
            <span className="text-[#374151]">
              {formatRelativeTime(item.published_at || item.updated_at || item.created_at)}
            </span>
          </div>

          {/* Reactions + Instagram Story image share */}
          {(onReact || onShareStory) && (item.status === 'published' || !item.is_owner) && (
            <div className="flex flex-wrap items-center gap-1.5">
              {onReact &&
                item.status === 'published' &&
                REACTION_META.map(({ key, label, icon: Icon }) => {
                  const active = item.reactions?.my_reactions?.includes(key)
                  const count = item.reactions?.counts?.[key] || 0
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => onReact(item, key)}
                      title={label}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-bold transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#227DFF] text-white border-[#0B2559]'
                          : 'bg-white/70 text-[#111827] border-[#0B2559]/30 hover:bg-white'
                      }`}
                    >
                      <Icon className="w-3 h-3" />
                      {count > 0 ? count : label}
                    </button>
                  )
                })}
              {onShareStory && !item.is_owner && (
                <button
                  type="button"
                  onClick={() => onShareStory(item)}
                  title="Share as Instagram Story image"
                  className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B2559] bg-[#F7FE53] hover:bg-[#fbfd7f] px-3 py-1 text-xs font-bold text-[#111827] transition-colors cursor-pointer ml-auto"
                >
                  <Instagram className="w-3.5 h-3.5" /> Share Image
                </button>
              )}
              {!item.is_owner && (onReport || onBlockAuthor) && (
                <div className="flex items-center gap-1 w-full sm:w-auto pt-1 sm:pt-0">
                  {onReport && (
                    <button
                      type="button"
                      onClick={() => onReport(item)}
                      title="Report inappropriate content"
                      aria-label="Report note"
                      className="inline-flex items-center gap-1 rounded-full border border-[#991B1B]/35 bg-white/75 hover:bg-[#FEE2E2] px-2.5 py-1 text-[11px] font-bold text-[#991B1B] cursor-pointer"
                    >
                      <Flag className="w-3 h-3" /> Report
                    </button>
                  )}
                  {onBlockAuthor && (
                    <button
                      type="button"
                      onClick={() => onBlockAuthor(item)}
                      title="Block author and hide their posts"
                      aria-label="Block author"
                      className="inline-flex items-center gap-1 rounded-full border border-[#0B2559]/30 bg-white/75 hover:bg-[#E5E7EB] px-2.5 py-1 text-[11px] font-bold text-[#374151] cursor-pointer"
                    >
                      <Ban className="w-3 h-3" /> Block
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Owner action buttons */}
          {item.is_owner && (onEdit || onPublish || onUnpublish || onShare || onShareStory || onDelete) && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {onEdit && (
                <button
                  type="button"
                  onClick={() => onEdit(item)}
                  className="inline-flex items-center gap-1 rounded-md bg-white/85 hover:bg-white border border-[#0B2559]/40 px-2.5 py-1 text-xs font-bold text-[#111827] cursor-pointer"
                >
                  <Edit3 className="w-3 h-3" /> Edit
                </button>
              )}
              {item.status === 'draft' && onPublish && (
                <button
                  type="button"
                  onClick={() => onPublish(item)}
                  className="inline-flex items-center gap-1 rounded-md bg-[#227DFF] hover:bg-[#1562D8] border border-[#0B2559] px-2.5 py-1 text-xs font-bold text-white cursor-pointer"
                >
                  <Globe className="w-3 h-3" /> Publish
                </button>
              )}
              {item.status === 'published' && onUnpublish && (
                <button
                  type="button"
                  onClick={() => onUnpublish(item)}
                  className="inline-flex items-center gap-1 rounded-md bg-white/85 hover:bg-white border border-[#0B2559]/40 px-2.5 py-1 text-xs font-bold text-[#111827] cursor-pointer"
                >
                  <Undo2 className="w-3 h-3" /> Unpublish
                </button>
              )}
              {onShareStory && (
                <button
                  type="button"
                  onClick={() => onShareStory(item)}
                  title="Share this note as a 9:16 Instagram Story image card"
                  className="inline-flex items-center gap-1 rounded-md bg-[#F7FE53] hover:bg-[#fbfd7f] border-2 border-[#0B2559] px-2.5 py-1 text-xs font-bold text-[#111827] cursor-pointer"
                >
                  <Instagram className="w-3 h-3" /> Share Image
                </button>
              )}
              {onShare && (
                <button
                  type="button"
                  onClick={() => onShare(item)}
                  title="Share privately with a specific @username"
                  className="inline-flex items-center gap-1 rounded-md bg-white/85 hover:bg-white border border-[#0B2559]/40 px-2.5 py-1 text-xs font-bold text-[#111827] cursor-pointer"
                >
                  <Share2 className="w-3 h-3" /> Send to @
                </button>
              )}
              {onDelete && (
                <button
                  type="button"
                  onClick={() => onDelete(item)}
                  className="inline-flex items-center gap-1 rounded-md bg-[#FEE2E2] hover:bg-[#FECACA] border border-[#991B1B]/40 px-2.5 py-1 text-xs font-bold text-[#991B1B] cursor-pointer ml-auto"
                  aria-label="Delete note"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          )}
        </div>
      </article>

      {/* Attachment Lightbox — portaled to body so transforms never trap it off-screen */}
      {lightboxIdx !== null &&
        images[lightboxIdx] &&
        createPortal(
          <div
            className="fixed inset-0 z-[95] h-[100dvh] w-screen bg-[#0B2559]/92 flex flex-col items-center justify-center p-3 sm:p-6 overflow-hidden"
            role="dialog"
            aria-modal="true"
            onClick={() => setLightboxIdx(null)}
          >
            <div
              className="w-full max-w-4xl flex items-center justify-between mb-2.5 px-1"
              onClick={(e) => e.stopPropagation()}
            >
              <span className="rounded-full bg-white/15 text-white text-xs font-bold px-3 py-1">
                {lightboxIdx + 1} / {images.length}
              </span>
              <button
                type="button"
                onClick={() => setLightboxIdx(null)}
                aria-label="Close image viewer"
                className="rounded-full bg-white border-2 border-[#0B2559] p-1.5 sm:p-2 cursor-pointer"
              >
                <X className="w-5 h-5 text-[#111827]" />
              </button>
            </div>
            <div
              className="relative w-full max-w-4xl flex-1 min-h-0 flex items-center justify-center"
              onClick={(e) => e.stopPropagation()}
            >
              <img
                src={images[lightboxIdx].url}
                alt={images[lightboxIdx].original_filename || 'Attachment'}
                className="max-h-[76dvh] max-w-[94vw] w-auto h-auto object-contain rounded-lg border-2 border-white shadow-xl"
              />
              {images.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Previous attachment"
                    onClick={() => setLightboxIdx((lightboxIdx - 1 + images.length) % images.length)}
                    className="absolute left-1.5 sm:left-3 top-1/2 -translate-y-1/2 rounded-full bg-[#F7FE53]/95 border-2 border-[#0B2559] p-2 cursor-pointer shadow-md"
                  >
                    <ChevronLeft className="w-5 h-5 text-[#111827]" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next attachment"
                    onClick={() => setLightboxIdx((lightboxIdx + 1) % images.length)}
                    className="absolute right-1.5 sm:right-3 top-1/2 -translate-y-1/2 rounded-full bg-[#F7FE53]/95 border-2 border-[#0B2559] p-2 cursor-pointer shadow-md"
                  >
                    <ChevronRight className="w-5 h-5 text-[#111827]" />
                  </button>
                </>
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}
