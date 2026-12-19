import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { BookOpen, Plus, X } from 'lucide-react'
import { api } from '../../services/api'
import { useToast } from '../../context/ToastContext'
import type { StoryItem } from '../../types'
import { StoryCard } from '../../components/StoryCards/StoryCard'
import { ShareModal } from '../../components/Modals/ShareModal'
import { ConfirmModal } from '../../components/Modals/ConfirmModal'
import { EmptyState, ErrorState, LoadingState } from '../../components/Common/States'

export function StoryTimePage() {
  const { showToast } = useToast()
  const navigate = useNavigate()

  const [tab, setTab] = useState<'mine' | 'shared' | 'public'>('mine')
  const [stories, setStories] = useState<StoryItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [createOpen, setCreateOpen] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newDesc, setNewDesc] = useState('')
  const [creating, setCreating] = useState(false)

  const [shareTarget, setShareTarget] = useState<StoryItem | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<StoryItem | null>(null)
  const [deleting, setDeleting] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res =
        tab === 'mine'
          ? await api.listMyStories()
          : tab === 'shared'
            ? await api.listSharedStories()
            : await api.listPublicStories()
      setStories(res.items)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load stories.')
    } finally {
      setLoading(false)
    }
  }, [tab])

  useEffect(() => {
    void load()
  }, [load])

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault()
    if (!newTitle.trim()) return
    setCreating(true)
    try {
      const story = await api.createStory({
        title: newTitle.trim(),
        description: newDesc.trim(),
      })
      showToast('Story created as a private draft. Write your first chapter!', 'success')
      setCreateOpen(false)
      setNewTitle('')
      setNewDesc('')
      navigate(`/stories/${story.id}/edit`)
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not create story.', 'error')
    } finally {
      setCreating(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await api.deleteStory(deleteTarget.id)
      showToast('Story and its chapters deleted.', 'success')
      setDeleteTarget(null)
      await load()
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed.', 'error')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="dd-shell py-8 sm:py-12 space-y-8 animate-dd-fade">
      {/* Header faithful to Frame 3 */}
      <div className="text-center max-w-3xl mx-auto">
        <div className="dd-blue-pill mb-3">
          <h1 className="font-hand text-5xl sm:text-6xl font-bold leading-none px-3">
            Story Time
          </h1>
        </div>
        <p className="font-hand text-3xl sm:text-4xl font-bold text-[#9A2B00]">
          Ogni storia merita di essere raccontata.
        </p>
        <p className="font-note text-lg text-[#7C2D12] mt-1">
          (The unexpected encounters, the unbelievable coincidences, the beautiful chaos and the
          stories that are too good to keep to yourself.)
        </p>
      </div>

      {/* Action bar */}
      <div className="dd-blue-panel p-5 sm:p-6 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        <div className="flex flex-wrap gap-2">
          {[
            { key: 'mine' as const, label: 'My Stories' },
            { key: 'shared' as const, label: 'Shared with Me' },
            { key: 'public' as const, label: 'Published Stories' },
          ].map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`px-4 py-1.5 rounded-lg text-sm font-bold border-2 cursor-pointer transition-colors ${
                tab === t.key
                  ? 'bg-[#F7FE53] text-[#111827] border-[#0B2559]'
                  : 'bg-[#0D4299]/60 text-white border-white/30 hover:bg-[#0D4299]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <button type="button" onClick={() => setCreateOpen(true)} className="dd-btn-yellow text-sm">
          <Plus className="w-4 h-4" /> Create Story
        </button>
      </div>

      {loading ? (
        <LoadingState label="Opening your bookshelf..." />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void load()} />
      ) : stories.length === 0 ? (
        <EmptyState
          title={
            tab === 'mine'
              ? 'Begin your first story'
              : tab === 'shared'
                ? 'No private stories shared with you yet'
                : 'No published public stories yet'
          }
          description={
            tab === 'mine'
              ? 'Create a parent story collection and fill it with as many chapters as you need. Saving chapters keeps everything strictly private until you publish or share.'
              : tab === 'shared'
                ? 'When someone shares a private story with your @username, it will appear right here.'
                : 'Publish a Story Time collection publicly when you want others to read it.'
          }
          action={
            tab === 'mine' ? (
              <button type="button" onClick={() => setCreateOpen(true)} className="dd-btn-primary">
                <BookOpen className="w-4 h-4" /> Create your first story
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {stories.map((s) => (
            <StoryCard
              key={s.id}
              story={s}
              onShare={(st) => setShareTarget(st)}
              onDelete={(st) => setDeleteTarget(st)}
            />
          ))}
        </div>
      )}

      {/* Create Story Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-[#0B2559]/65 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="Create new story"
        >
          <form
            onSubmit={(e) => void handleCreate(e)}
            className="animate-dd-paper dd-paper-card w-full max-w-lg p-6 sm:p-7 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-[#227DFF]">
                  New Story Time Collection
                </p>
                <h2 className="font-hand text-4xl font-bold text-[#111827] leading-none mt-1">
                  Name your story
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="Close modal"
                className="rounded-lg border-2 border-[#111827] p-1 hover:bg-[#F3F4F6] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-[#374151]">
              This creates a private parent story where you can write, add, and reorder unlimited
              chapters.
            </p>

            <div>
              <label htmlFor="new-story-title" className="block text-sm font-bold text-[#111827] mb-1">
                Story title
              </label>
              <input
                id="new-story-title"
                type="text"
                required
                maxLength={180}
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. The Days That Made Me"
                className="dd-input font-semibold"
                autoFocus
              />
            </div>

            <div>
              <label htmlFor="new-story-desc" className="block text-sm font-bold text-[#111827] mb-1">
                Description <span className="font-normal text-[#4B5563]">(optional)</span>
              </label>
              <textarea
                id="new-story-desc"
                rows={3}
                maxLength={2000}
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="What is this story about?"
                className="dd-input resize-y"
              />
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="dd-btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" disabled={creating} className="dd-btn-primary">
                {creating ? 'Creating...' : 'Create & write Chapter 1'}
              </button>
            </div>
          </form>
        </div>
      )}

      {shareTarget && (
        <ShareModal
          open={Boolean(shareTarget)}
          contentType="story"
          contentId={shareTarget.id}
          contentTitle={shareTarget.title}
          onClose={() => setShareTarget(null)}
          onChanged={() => void load()}
        />
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete story?"
        description={`"${deleteTarget?.title}" and all ${deleteTarget?.chapter_count || 0} of its chapters will be permanently deleted.`}
        confirmLabel="Delete story"
        loading={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  )
}
