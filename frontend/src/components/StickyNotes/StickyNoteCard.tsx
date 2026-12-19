import {
  Edit3,
  Globe,
  Heart,
  Lightbulb,
  Lock,
  Share2,
  Sparkles,
  Trash2,
  Undo2,
  UserCheck,
  ShieldAlert,
} from 'lucide-react'
import type { OpinionItem, ReactionType } from '../../types'
import { formatRelativeTime } from '../../utils/dates'
import { StatusBadge } from '../Decorative/StatusBadge'

interface StickyNoteCardProps {
  item: OpinionItem
  showAuthor?: boolean
  onEdit?: (item: OpinionItem) => void
  onPublish?: (item: OpinionItem) => void
  onUnpublish?: (item: OpinionItem) => void
  onShare?: (item: OpinionItem) => void
  onDelete?: (item: OpinionItem) => void
  onReact?: (item: OpinionItem, reaction: ReactionType) => void
  rotationClass?: string
}

const REACTION_META: Array<{ key: ReactionType; label: string; icon: typeof Heart }> = [
  { key: 'resonate', label: 'Resonates', icon: Sparkles },
  { key: 'insightful', label: 'Insightful', icon: Lightbulb },
  { key: 'heart', label: 'Felt this', icon: Heart },
]

export function StickyNoteCard({
  item,
  showAuthor = true,
  onEdit,
  onPublish,
  onUnpublish,
  onShare,
  onDelete,
  onReact,
  rotationClass = '',
}: StickyNoteCardProps) {
  const isAnon = item.author_status === 'anonymous'

  return (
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
      </div>

      <div className="mt-5 pt-3 border-t border-[#0B2559]/15 space-y-3">
        {/* Author & Timestamp row */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#1F2937]">
          {showAuthor ? (
            <span className="inline-flex items-center gap-1.5">
              {item.author_status === 'you' ? (
                <>
                  <UserCheck className="w-3.5 h-3.5 text-[#1562D8]" />
                  <span>You ({item.author_display})</span>
                </>
              ) : item.author_status === 'friend' ? (
                <>
                  <UserCheck className="w-3.5 h-3.5 text-[#047857]" />
                  <span>{item.author_display} · Friend</span>
                </>
              ) : isAnon ? (
                <>
                  <ShieldAlert className="w-3.5 h-3.5 text-[#4B5563]" />
                  <span>Anonymous</span>
                </>
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5 text-[#1562D8]" />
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

        {/* Reactions (shown on published feed items) */}
        {onReact && item.status === 'published' && (
          <div className="flex flex-wrap items-center gap-1.5">
            {REACTION_META.map(({ key, label, icon: Icon }) => {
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
          </div>
        )}

        {/* Owner action buttons */}
        {item.is_owner && (onEdit || onPublish || onUnpublish || onShare || onDelete) && (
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
            {onShare && (
              <button
                type="button"
                onClick={() => onShare(item)}
                className="inline-flex items-center gap-1 rounded-md bg-white/85 hover:bg-white border border-[#0B2559]/40 px-2.5 py-1 text-xs font-bold text-[#111827] cursor-pointer"
              >
                <Share2 className="w-3 h-3" /> Share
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
  )
}
