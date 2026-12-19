import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, BookOpen, Edit3, Globe, Share2, Trash2, Undo2 } from 'lucide-react'
import { api } from '../../services/api'
import { useToast } from '../../context/ToastContext'
import type { StoryItem } from '../../types'
import { StatusBadge } from '../../components/Decorative/StatusBadge'
import { ShareModal } from '../../components/Modals/ShareModal'
import { PublishStoryModal } from '../../components/Modals/PublishStoryModal'
import { ConfirmModal } from '../../components/Modals/ConfirmModal'
import { ErrorState, LoadingState } from '../../components/Common/States'
import { formatShortDate } from '../../utils/dates'

export function StoryReaderPage() {
  const { storyId = '' } = useParams()
  const navigate = useNavigate()
  const { showToast } = useToast()

  const [story, setStory] = useState<StoryItem | null>(null)
  const [activeIdx, setActiveIdx] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [shareOpen, setShareOpen] = useState(false)
  const [publishOpen, setPublishOpen] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await api.getStory(storyId)
      setStory(data)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'This story does not exist or you no longer have access.',
      )
    } finally {
      setLoading(false)
    }
  }, [storyId])

  useEffect(() => {
    void load()
  }, [load])

  const handlePublish = async (payload: {
    title: string
    description: string
    visibility: 'public' | 'shared' | 'private'
  }) => {
    if (!story) return
    setPublishing(true)
    try {
      const updated = await api.publishStory(story.id, payload)
      setStory(updated)
      setPublishOpen(false)
      showToast('Story Time collection published!', 'success')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Publish failed.', 'error')
    } finally {
      setPublishing(false)
    }
  }

  const handleUnpublish = async () => {
    if (!story) return
    try {
      const updated = await api.unpublishStory(story.id)
      setStory(updated)
      showToast('Story moved back to private draft.', 'info')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unpublish failed.', 'error')
    }
  }

  const handleDelete = async () => {
    if (!story) return
    setDeleting(true)
    try {
      await api.deleteStory(story.id)
      showToast('Story deleted.', 'success')
      navigate('/stories')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed.', 'error')
    } finally {
      setDeleting(false)
    }
  }

  if (loading) {
    return (
      <div className="dd-shell py-14">
        <LoadingState label="Opening story..." />
      </div>
    )
  }

  if (error || !story) {
    return (
      <div className="dd-shell py-14 space-y-5 text-center">
        <ErrorState message={error || 'Story not found.'} />
        <Link to="/stories" className="dd-btn-secondary inline-flex">
          <ArrowLeft className="w-4 h-4" /> Back to Story Time
        </Link>
      </div>
    )
  }

  const chapters = story.chapters || []
  const current = chapters[activeIdx] || null

  return (
    <div className="dd-shell py-8 sm:py-12 max-w-5xl mx-auto space-y-7 animate-dd-fade">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to="/stories" className="dd-btn-secondary text-sm py-1.5 px-3">
          <ArrowLeft className="w-4 h-4" /> Story Time
        </Link>
        {story.is_owner && (
          <div className="flex flex-wrap items-center gap-2">
            <Link to={`/stories/${story.id}/edit`} className="dd-btn-secondary text-sm py-1.5 px-3">
              <Edit3 className="w-4 h-4" /> Edit & Chapters
            </Link>
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              className="dd-btn-secondary text-sm py-1.5 px-3"
            >
              <Share2 className="w-4 h-4" /> Share
            </button>
            {story.status === 'published' ? (
              <button
                type="button"
                onClick={() => void handleUnpublish()}
                className="dd-btn-secondary text-sm py-1.5 px-3"
              >
                <Undo2 className="w-4 h-4" /> Unpublish
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setPublishOpen(true)}
                className="dd-btn-primary text-sm py-1.5 px-3"
              >
                <Globe className="w-4 h-4" /> Publish
              </button>
            )}
            <button
              type="button"
              onClick={() => setDeleteOpen(true)}
              aria-label="Delete story"
              className="dd-btn-danger text-sm py-1.5 px-3"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Story Hero Card */}
      <header className="dd-blue-panel overflow-hidden">
        {story.cover_image_url && (
          <img
            src={story.cover_image_url}
            alt={story.title}
            className="w-full max-h-80 object-cover border-b-2 border-[#0B2559]"
          />
        )}
        <div className="p-6 sm:p-9 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge
              status={story.status}
              visibility={story.visibility}
              shareCount={story.share_count || 0}
            />
            <span className="text-xs font-bold text-white/90">
              by @{story.author_username} · {chapters.length}{' '}
              {chapters.length === 1 ? 'chapter' : 'chapters'} · Updated{' '}
              {formatShortDate(story.updated_at)}
            </span>
          </div>
          <h1 className="font-hand text-5xl sm:text-6xl font-bold text-[#F7FE53] leading-tight break-words">
            {story.title}
          </h1>
          {story.description && (
            <p className="text-white/95 text-base sm:text-lg leading-relaxed max-w-3xl">
              {story.description}
            </p>
          )}
        </div>
      </header>

      {chapters.length === 0 ? (
        <div className="dd-paper-card p-10 text-center space-y-3">
          <BookOpen className="w-8 h-8 text-[#227DFF] mx-auto" />
          <p className="font-hand text-3xl font-bold text-[#111827]">No chapters written yet</p>
          {story.is_owner && (
            <Link to={`/stories/${story.id}/edit`} className="dd-btn-primary inline-flex">
              Write Chapter 1
            </Link>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Chapter List Sidebar */}
          <aside className="lg:col-span-4 dd-paper-card p-4 space-y-2 lg:sticky lg:top-24">
            <h2 className="font-hand text-3xl font-bold text-[#111827] px-2 pb-2 border-b border-[#111827]/15">
              Chapters
            </h2>
            <ol className="space-y-1.5">
              {chapters.map((ch, idx) => (
                <li key={ch.id}>
                  <button
                    type="button"
                    onClick={() => setActiveIdx(idx)}
                    className={`w-full text-left rounded-lg px-3 py-2.5 border-2 transition-colors cursor-pointer ${
                      idx === activeIdx
                        ? 'bg-[#227DFF] text-white border-[#0B2559] shadow-[2px_2px_0px_#0B2559]'
                        : 'bg-white text-[#111827] border-transparent hover:border-[#0B2559]/30'
                    }`}
                  >
                    <p
                      className={`text-[11px] font-bold uppercase tracking-wide ${
                        idx === activeIdx ? 'text-[#F7FE53]' : 'text-[#227DFF]'
                      }`}
                    >
                      Chapter {idx + 1}
                    </p>
                    <p className="font-bold text-sm truncate">{ch.title}</p>
                  </button>
                </li>
              ))}
            </ol>
          </aside>

          {/* Reading Pane */}
          <article className="lg:col-span-8 dd-paper-card p-6 sm:p-10 space-y-5">
            {current && (
              <>
                <div className="border-b-2 border-[#111827]/15 pb-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#227DFF]">
                    Chapter {activeIdx + 1} of {chapters.length}
                  </p>
                  <h2 className="font-hand text-4xl sm:text-5xl font-bold text-[#111827] leading-tight mt-1">
                    {current.title}
                  </h2>
                </div>
                <div className="text-[#1F2937] text-base sm:text-[1.0625rem] leading-[1.9] whitespace-pre-wrap break-words font-normal">
                  {current.content || (
                    <span className="italic text-[#6B7280]">(This chapter is empty.)</span>
                  )}
                </div>

                {/* Next / Previous chapter */}
                <div className="flex items-center justify-between pt-6 border-t-2 border-[#111827]/15 gap-3">
                  <button
                    type="button"
                    disabled={activeIdx === 0}
                    onClick={() => setActiveIdx((i) => Math.max(0, i - 1))}
                    className="dd-btn-secondary text-sm disabled:opacity-40"
                  >
                    ← Previous
                  </button>
                  <button
                    type="button"
                    disabled={activeIdx >= chapters.length - 1}
                    onClick={() => setActiveIdx((i) => Math.min(chapters.length - 1, i + 1))}
                    className="dd-btn-primary text-sm disabled:opacity-40"
                  >
                    Next Chapter →
                  </button>
                </div>
              </>
            )}
          </article>
        </div>
      )}

      <ShareModal
        open={shareOpen}
        contentType="story"
        contentId={story.id}
        contentTitle={story.title}
        onClose={() => setShareOpen(false)}
        onChanged={() => void load()}
      />

      <PublishStoryModal
        open={publishOpen}
        story={story}
        chapters={chapters}
        publishing={publishing}
        onClose={() => setPublishOpen(false)}
        onConfirm={handlePublish}
      />

      <ConfirmModal
        open={deleteOpen}
        title="Delete story?"
        description={`"${story.title}" and all ${chapters.length} chapters will be permanently deleted.`}
        confirmLabel="Delete story"
        loading={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteOpen(false)}
      />
    </div>
  )
}
