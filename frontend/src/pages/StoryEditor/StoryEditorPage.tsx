import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Eye,
  Globe,
  ImagePlus,
  Plus,
  Save,
  Share2,
  Trash2,
  Undo2,
} from 'lucide-react'
import { api } from '../../services/api'
import { uploadStoryCover } from '../../services/uploads'
import { useToast } from '../../context/ToastContext'
import type { ChapterItem, StoryItem } from '../../types'
import { StatusBadge } from '../../components/Decorative/StatusBadge'
import { ShareModal } from '../../components/Modals/ShareModal'
import { PublishStoryModal } from '../../components/Modals/PublishStoryModal'
import { ConfirmModal } from '../../components/Modals/ConfirmModal'
import { ErrorState, LoadingState } from '../../components/Common/States'

export function StoryEditorPage() {
  const { storyId = '' } = useParams()
  const navigate = useNavigate()
  const { showToast } = useToast()

  const [story, setStory] = useState<StoryItem | null>(null)
  const [chapters, setChapters] = useState<ChapterItem[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [storyTitle, setStoryTitle] = useState('')
  const [storyDesc, setStoryDesc] = useState('')
  const [savingMeta, setSavingMeta] = useState(false)
  const [uploadingCover, setUploadingCover] = useState(false)

  const [chapTitle, setChapTitle] = useState('')
  const [chapContent, setChapContent] = useState('')
  const [savingChap, setSavingChap] = useState(false)
  const [chapDirty, setChapDirty] = useState(false)

  const [publishOpen, setPublishOpen] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [deleteChapTarget, setDeleteChapTarget] = useState<ChapterItem | null>(null)
  const [deletingChap, setDeletingChap] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await api.getStory(storyId)
      if (!data.is_owner) {
        setError('Only the author can edit this story.')
        return
      }
      setStory(data)
      setStoryTitle(data.title)
      setStoryDesc(data.description)
      const list = data.chapters || []
      setChapters(list)
      if (list.length > 0 && !selectedId) {
        setSelectedId(list[0].id)
        setChapTitle(list[0].title)
        setChapContent(list[0].content)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load story editor.')
    } finally {
      setLoading(false)
    }
  }, [storyId, selectedId])

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storyId])

  const selectChapter = (ch: ChapterItem) => {
    setSelectedId(ch.id)
    setChapTitle(ch.title)
    setChapContent(ch.content)
    setChapDirty(false)
  }

  const saveStoryMeta = async () => {
    if (!story || !storyTitle.trim()) return
    setSavingMeta(true)
    try {
      const updated = await api.updateStory(story.id, {
        title: storyTitle.trim(),
        description: storyDesc.trim(),
      })
      setStory(updated)
      showToast('Story details saved (still private until you publish).', 'success')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save story details.', 'error')
    } finally {
      setSavingMeta(false)
    }
  }

  const handleCoverUpload = async (file?: File) => {
    if (!story || !file) return
    setUploadingCover(true)
    try {
      const updated = await uploadStoryCover(story.id, file)
      setStory(updated)
      showToast('Cover image uploaded!', 'success')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Cover upload failed.', 'error')
    } finally {
      setUploadingCover(false)
    }
  }

  const addNewChapter = async () => {
    if (!story) return
    const nextNum = chapters.length + 1
    try {
      const created = await api.addChapter(story.id, {
        title: `Chapter ${nextNum}`,
        content: '',
      })
      const nextList = [...chapters, created]
      setChapters(nextList)
      selectChapter(created)
      showToast(`Added Chapter ${nextNum} to "${story.title}".`, 'success')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not add chapter.', 'error')
    }
  }

  const saveCurrentChapter = async () => {
    if (!story) return
    if (!chapTitle.trim()) {
      showToast('Please enter a chapter title.', 'error')
      return
    }
    setSavingChap(true)
    try {
      if (selectedId) {
        const updated = await api.updateChapter(story.id, selectedId, {
          title: chapTitle.trim(),
          content: chapContent,
        })
        setChapters((prev) => prev.map((c) => (c.id === updated.id ? updated : c)))
        setChapDirty(false)
        showToast('Chapter saved! Your story remains private until published.', 'success')
      } else {
        // Creating the very first chapter directly from the empty state
        const created = await api.addChapter(story.id, {
          title: chapTitle.trim(),
          content: chapContent,
        })
        setChapters([created])
        setSelectedId(created.id)
        setChapDirty(false)
        showToast('First chapter saved!', 'success')
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save chapter.', 'error')
    } finally {
      setSavingChap(false)
    }
  }

  const moveChapter = async (idx: number, direction: -1 | 1) => {
    if (!story) return
    const targetIdx = idx + direction
    if (targetIdx < 0 || targetIdx >= chapters.length) return
    const copy = [...chapters]
    const [moved] = copy.splice(idx, 1)
    copy.splice(targetIdx, 0, moved)
    setChapters(copy)
    try {
      const reordered = await api.reorderChapters(
        story.id,
        copy.map((c) => c.id),
      )
      setChapters(reordered)
      showToast('Chapter order updated.', 'info')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Reorder failed.', 'error')
      await load()
    }
  }

  const confirmDeleteChapter = async () => {
    if (!story || !deleteChapTarget) return
    setDeletingChap(true)
    try {
      await api.deleteChapter(story.id, deleteChapTarget.id)
      const remaining = chapters.filter((c) => c.id !== deleteChapTarget.id)
      setChapters(remaining)
      if (selectedId === deleteChapTarget.id) {
        if (remaining.length > 0) {
          selectChapter(remaining[0])
        } else {
          setSelectedId(null)
          setChapTitle('')
          setChapContent('')
          setChapDirty(false)
        }
      }
      setDeleteChapTarget(null)
      showToast('Chapter deleted.', 'success')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed.', 'error')
    } finally {
      setDeletingChap(false)
    }
  }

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
      setStoryTitle(updated.title)
      setStoryDesc(updated.description)
      setPublishOpen(false)
      showToast('Story Time collection published!', 'success')
      navigate(`/stories/${updated.id}`)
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
      showToast('Story returned to private draft.', 'info')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to unpublish.', 'error')
    }
  }

  if (loading) {
    return (
      <div className="dd-shell py-14">
        <LoadingState label="Opening story studio..." />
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

  return (
    <div className="dd-shell py-6 sm:py-10 space-y-6 animate-dd-fade">
      {/* Top toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <Link to="/stories" className="dd-btn-secondary text-sm py-1.5 px-3">
            <ArrowLeft className="w-4 h-4" /> Stories
          </Link>
          <StatusBadge
            status={story.status}
            visibility={story.visibility}
            shareCount={story.share_count || 0}
          />
          {chapDirty && (
            <span className="text-xs font-bold text-[#9A2B00] bg-[#FAF98A] border border-[#9A2B00] px-2.5 py-0.5 rounded-full">
              Unsaved chapter changes
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link to={`/stories/${story.id}`} className="dd-btn-secondary text-sm py-1.5 px-3">
            <Eye className="w-4 h-4" /> Preview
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
              <Globe className="w-4 h-4" /> Publish Story
            </button>
          )}
        </div>
      </div>

      {/* Parent Story Collection Metadata */}
      <section className="dd-blue-panel p-5 sm:p-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-end">
          <div className="lg:col-span-5">
            <label htmlFor="st-title" className="block text-xs font-bold uppercase tracking-wide text-[#F7FE53] mb-1">
              Story Collection Title
            </label>
            <input
              id="st-title"
              type="text"
              value={storyTitle}
              onChange={(e) => setStoryTitle(e.target.value)}
              maxLength={180}
              className="dd-input font-bold"
            />
          </div>
          <div className="lg:col-span-4">
            <label htmlFor="st-desc" className="block text-xs font-bold uppercase tracking-wide text-[#F7FE53] mb-1">
              Description
            </label>
            <input
              id="st-desc"
              type="text"
              value={storyDesc}
              onChange={(e) => setStoryDesc(e.target.value)}
              maxLength={2000}
              placeholder="Short summary..."
              className="dd-input"
            />
          </div>
          <div className="lg:col-span-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={savingMeta}
              onClick={() => void saveStoryMeta()}
              className="dd-btn-yellow text-xs py-2.5 px-3 flex-1"
            >
              <Save className="w-3.5 h-3.5" /> {savingMeta ? 'Saving...' : 'Save Info'}
            </button>
            <label className="dd-btn-secondary text-xs py-2.5 px-3 cursor-pointer">
              <ImagePlus className="w-3.5 h-3.5" /> {uploadingCover ? '...' : 'Cover'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                onChange={(e) => void handleCoverUpload(e.target.files?.[0])}
              />
            </label>
          </div>
        </div>
        {story.cover_image_url && (
          <div className="mt-4 flex items-center gap-3">
            <img
              src={story.cover_image_url}
              alt="Story cover"
              className="h-14 w-24 object-cover rounded-lg border-2 border-white"
            />
            <button
              type="button"
              onClick={async () => {
                const updated = await api.removeStoryCover(story.id)
                setStory(updated)
                showToast('Cover removed.', 'info')
              }}
              className="text-xs font-bold text-[#F7FE53] hover:underline cursor-pointer"
            >
              Remove cover
            </button>
          </div>
        )}
      </section>

      {/* Main Split: Chapter Sidebar + Distraction-Free Lined Paper Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <aside className="lg:col-span-4 dd-paper-card p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-[#111827]/15 pb-2">
            <h2 className="font-hand text-3xl font-bold text-[#111827]">
              Chapters ({chapters.length})
            </h2>
            <button
              type="button"
              onClick={() => void addNewChapter()}
              className="dd-btn-primary text-xs py-1.5 px-2.5"
            >
              <Plus className="w-3.5 h-3.5" /> Add
            </button>
          </div>

          {chapters.length === 0 ? (
            <p className="text-xs text-[#4B5563] py-4 text-center">
              Write your first chapter on the right and click Save Chapter.
            </p>
          ) : (
            <ol className="space-y-2">
              {chapters.map((ch, idx) => (
                <li
                  key={ch.id}
                  className={`rounded-lg border-2 p-2.5 transition-colors ${
                    ch.id === selectedId
                      ? 'bg-[#B8FFF7] border-[#0B2559] shadow-[3px_3px_0px_rgba(11,37,89,0.2)]'
                      : 'bg-white border-[#111827]/20'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => selectChapter(ch)}
                    className="w-full text-left cursor-pointer"
                  >
                    <span className="text-[11px] font-bold uppercase text-[#1562D8]">
                      Chapter {idx + 1}
                    </span>
                    <p className="font-bold text-sm text-[#111827] truncate">{ch.title}</p>
                  </button>
                  <div className="flex items-center gap-1 mt-2 pt-1.5 border-t border-[#111827]/10">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => void moveChapter(idx, -1)}
                      aria-label="Move chapter up"
                      className="p-1 rounded bg-white/80 hover:bg-white border border-[#111827]/25 disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === chapters.length - 1}
                      onClick={() => void moveChapter(idx, 1)}
                      aria-label="Move chapter down"
                      className="p-1 rounded bg-white/80 hover:bg-white border border-[#111827]/25 disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteChapTarget(ch)}
                      aria-label="Delete chapter"
                      className="p-1 rounded bg-[#FEE2E2] hover:bg-[#FECACA] text-[#991B1B] border border-[#991B1B]/30 ml-auto cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </aside>

        {/* Distraction-free chapter editor */}
        <section className="lg:col-span-8 dd-paper-card p-5 sm:p-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wider text-[#227DFF]">
              {selectedId
                ? `Editing Chapter ${chapters.findIndex((c) => c.id === selectedId) + 1}`
                : 'Write Chapter 1'}
            </p>
            <button
              type="button"
              disabled={savingChap}
              onClick={() => void saveCurrentChapter()}
              className="dd-btn-primary text-sm py-2 px-4"
            >
              <Save className="w-4 h-4" />
              {savingChap ? 'Saving...' : 'Save Chapter'}
            </button>
          </div>

          <input
            type="text"
            value={chapTitle}
            onChange={(e) => {
              setChapTitle(e.target.value)
              setChapDirty(true)
            }}
            maxLength={180}
            placeholder="Chapter title (e.g. Chapter 1: The Beginning)"
            className="w-full bg-transparent border-b-2 border-[#0B2559]/30 focus:border-[#227DFF] focus:outline-none py-2 font-hand text-4xl font-bold text-[#111827] placeholder:text-[#9CA3AF]"
          />

          <textarea
            value={chapContent}
            onChange={(e) => {
              setChapContent(e.target.value)
              setChapDirty(true)
            }}
            rows={16}
            placeholder="Start telling the story... Every chapter stays inside this Story Time collection and remains private until you click Publish Story."
            className="w-full dd-lined-paper rounded-lg border-2 border-[#0B2559]/25 focus:border-[#227DFF] focus:outline-none p-4 text-[#1F2937] text-base resize-y"
          />

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#4B5563]">
            <span>
              {chapContent.trim() ? chapContent.trim().split(/\s+/).length : 0} words · Saving a
              chapter never auto-publishes the story.
            </span>
            <button
              type="button"
              onClick={() => void addNewChapter()}
              className="font-bold text-[#1562D8] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add another chapter
            </button>
          </div>
        </section>
      </div>

      <PublishStoryModal
        open={publishOpen}
        story={story}
        chapters={chapters}
        publishing={publishing}
        onClose={() => setPublishOpen(false)}
        onConfirm={handlePublish}
      />

      <ShareModal
        open={shareOpen}
        contentType="story"
        contentId={story.id}
        contentTitle={story.title}
        onClose={() => setShareOpen(false)}
        onChanged={() => void load()}
      />

      <ConfirmModal
        open={Boolean(deleteChapTarget)}
        title="Delete chapter?"
        description={`"${deleteChapTarget?.title}" will be permanently removed from this story.`}
        confirmLabel="Delete chapter"
        loading={deletingChap}
        onConfirm={() => void confirmDeleteChapter()}
        onCancel={() => setDeleteChapTarget(null)}
      />
    </div>
  )
}
