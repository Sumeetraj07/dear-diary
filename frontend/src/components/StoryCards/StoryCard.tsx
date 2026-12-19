import { Link } from 'react-router-dom'
import { BookOpen, Edit3, Share2, Trash2 } from 'lucide-react'
import type { StoryItem } from '../../types'
import { formatShortDate } from '../../utils/dates'
import { StatusBadge } from '../Decorative/StatusBadge'

interface StoryCardProps {
  story: StoryItem
  onShare?: (story: StoryItem) => void
  onDelete?: (story: StoryItem) => void
}

export function StoryCard({ story, onShare, onDelete }: StoryCardProps) {
  return (
    <article className="group relative rounded-xl border-2 border-[#0B2559] bg-[#FFFDF4] overflow-hidden shadow-[6px_6px_0px_rgba(11,37,89,0.2)] transition-transform hover:-translate-y-1 flex flex-col">
      {story.cover_image_url ? (
        <div className="h-44 overflow-hidden border-b-2 border-[#0B2559] bg-[#227DFF]">
          <img
            src={story.cover_image_url}
            alt={story.title}
            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
          />
        </div>
      ) : (
        <div className="h-32 bg-[#227DFF] border-b-2 border-[#0B2559] flex items-center justify-between px-5">
          <BookOpen className="w-10 h-10 text-[#F7FE53]" />
          <span className="font-hand text-3xl text-[#F7FE53]/90 font-bold">
            {story.chapter_count} {story.chapter_count === 1 ? 'chapter' : 'chapters'}
          </span>
        </div>
      )}

      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <StatusBadge
              status={story.status}
              visibility={story.visibility}
              shareCount={story.share_count || 0}
            />
            <span className="text-xs font-semibold text-[#4B5563]">
              {formatShortDate(story.updated_at)}
            </span>
          </div>

          <Link to={`/stories/${story.id}`} className="block">
            <h3 className="font-hand text-3xl font-bold text-[#111827] leading-tight group-hover:text-[#227DFF] transition-colors break-words">
              {story.title}
            </h3>
          </Link>
          {story.description && (
            <p className="text-sm text-[#374151] mt-1.5 line-clamp-2 leading-relaxed">
              {story.description}
            </p>
          )}
          <p className="text-xs font-semibold text-[#4B5563] mt-2">
            by @{story.author_username} · {story.chapter_count}{' '}
            {story.chapter_count === 1 ? 'chapter' : 'chapters'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#111827]/12">
          <Link to={`/stories/${story.id}`} className="dd-btn-primary text-xs py-1.5 px-3">
            Read
          </Link>
          {story.is_owner && (
            <>
              <Link
                to={`/stories/${story.id}/edit`}
                className="dd-btn-secondary text-xs py-1.5 px-3"
              >
                <Edit3 className="w-3.5 h-3.5" /> Edit
              </Link>
              {onShare && (
                <button
                  type="button"
                  onClick={() => onShare(story)}
                  className="dd-btn-secondary text-xs py-1.5 px-3"
                >
                  <Share2 className="w-3.5 h-3.5" /> Share
                </button>
              )}
              {onDelete && (
                <button
                  type="button"
                  aria-label="Delete story"
                  onClick={() => onDelete(story)}
                  className="inline-flex items-center justify-center rounded-lg bg-[#FEE2E2] hover:bg-[#FECACA] border-2 border-[#991B1B]/40 p-1.5 text-[#991B1B] cursor-pointer ml-auto"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </article>
  )
}
