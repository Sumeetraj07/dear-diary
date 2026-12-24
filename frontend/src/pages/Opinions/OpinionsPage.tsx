import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Plus } from 'lucide-react'
import { api } from '../../services/api'
import { uploadNoteImages } from '../../services/uploads'
import { useToast } from '../../context/ToastContext'
import type { NoteSong, OpinionItem } from '../../types'
import { CurvedArrowLeft, CurvedArrowRight } from '../../components/Decorative/CurvedArrows'
import { StickyNoteStack } from '../../components/StickyNotes/StickyNoteStack'
import { StickyNoteCard } from '../../components/StickyNotes/StickyNoteCard'
import { StickyNoteModal } from '../../components/StickyNotes/StickyNoteModal'
import { ShareModal } from '../../components/Modals/ShareModal'
import { StoryShareModal } from '../../components/Modals/StoryShareModal'
import { ConfirmModal } from '../../components/Modals/ConfirmModal'
import { EmptyState, ErrorState, LoadingState } from '../../components/Common/States'

export function OpinionsPage() {
  const { showToast } = useToast()
  const [items, setItems] = useState<OpinionItem[]>([])
  const [filter, setFilter] = useState<'all' | 'draft' | 'published'>('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<OpinionItem | null>(null)
  const [saving, setSaving] = useState(false)

  const [shareTarget, setShareTarget] = useState<OpinionItem | null>(null)
  const [storyTarget, setStoryTarget] = useState<OpinionItem | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<OpinionItem | null>(null)
  const [deleting, setDeleting] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await api.listMyOpinions(filter === 'all' ? undefined : filter)
      setItems(res.items)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load opinions.')
    } finally {
      setLoading(false)
    }
  }, [filter])

  useEffect(() => {
    void load()
  }, [load])

  const openCreate = () => {
    setEditing(null)
    setModalOpen(true)
  }

  const openEdit = (item: OpinionItem) => {
    setEditing(item)
    setModalOpen(true)
  }

  const handleSave = async (data: {
    title: string
    content: string
    note_color: string
    publishNow: boolean
    newFiles: File[]
    song: NoteSong | null
    completely_anonymous: boolean
    tagged_usernames: string[]
  }) => {
    setSaving(true)
    try {
      let savedId: string
      if (editing) {
        let updated = await api.updateOpinion(editing.id, {
          title: data.title,
          content: data.content,
          note_color: data.note_color,
          song: data.song,
          completely_anonymous: data.completely_anonymous,
          tagged_usernames: data.tagged_usernames,
        })
        if (data.publishNow && updated.status !== 'published') {
          updated = await api.publishOpinion(updated.id)
        }
        savedId = updated.id
        if (data.newFiles.length > 0) {
          await uploadNoteImages('opinion', savedId, data.newFiles)
        }
        showToast(data.publishNow ? 'Opinion updated & published!' : 'Opinion saved!', 'success')
      } else {
        let created = await api.createOpinion({
          title: data.title,
          content: data.content,
          note_color: data.note_color,
          song: data.song,
          completely_anonymous: data.completely_anonymous,
          tagged_usernames: data.tagged_usernames,
        })
        savedId = created.id
        if (data.newFiles.length > 0) {
          await uploadNoteImages('opinion', savedId, data.newFiles)
        }
        if (data.publishNow) {
          created = await api.publishOpinion(created.id)
          showToast('Opinion published to the Opinion Wall!', 'success')
        } else {
          showToast('Saved as a private sticky-note draft.', 'success')
        }
      }
      setModalOpen(false)
      await load()
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save opinion.', 'error')
    } finally {
      setSaving(false)
    }
  }

  const handleRemoveImage = async (noteId: string, imageId: string) => {
    await api.deleteNoteImage('opinion', noteId, imageId)
    showToast('Photo removed.', 'info')
    await load()
  }

  const handlePublish = async (item: OpinionItem) => {
    try {
      await api.publishOpinion(item.id)
      showToast('Published! Friends see your @username; others see Anonymous.', 'success')
      await load()
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Publish failed.', 'error')
    }
  }

  const handleUnpublish = async (item: OpinionItem) => {
    try {
      await api.unpublishOpinion(item.id)
      showToast('Moved back to private drafts.', 'info')
      await load()
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unpublish failed.', 'error')
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await api.deleteOpinion(deleteTarget.id)
      showToast('Opinion deleted.', 'success')
      setDeleteTarget(null)
      await load()
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed.', 'error')
    } finally {
      setDeleting(false)
    }
  }

  const rotations = ['-rotate-[0.8deg]', 'rotate-[0.9deg]', '-rotate-[0.4deg]', 'rotate-[0.6deg]']

  return (
    <div className="dd-shell py-8 sm:py-12 space-y-10 animate-dd-fade">
      {/* Header matching Frame 2 */}
      <div className="relative max-w-5xl mx-auto">
        <CurvedArrowLeft className="hidden lg:block absolute -left-8 xl:-left-14 top-4 w-32 h-52 pointer-events-none opacity-80" />
        <CurvedArrowRight className="hidden lg:block absolute -right-8 xl:-right-14 top-20 w-32 h-48 pointer-events-none opacity-80" />

        <div className="text-center mb-8">
          <div className="dd-blue-pill mb-3">
            <h1 className="font-hand text-5xl sm:text-6xl font-bold leading-none px-3">
              Opinions
            </h1>
          </div>
          <p className="font-hand text-3xl sm:text-4xl font-bold text-[#9A2B00]">
            Non tutte le verità piacciono a tutti.
          </p>
          <p className="font-note text-lg text-[#7C2D12] mt-1">
            (Not every truth pleases everyone — Write what you think, not what people expect.)
          </p>
        </div>

        {/* Blue container with interactive sticky note stack */}
        <div className="dd-blue-panel p-6 sm:p-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-6 space-y-4">
              <h2 className="font-hand text-4xl sm:text-5xl font-bold text-[#F7FE53] leading-none">
                Your sticky-note studio
              </h2>
              <p className="text-white text-sm sm:text-base leading-relaxed">
                Click the top sticky note to capture a new opinion. Every note is saved as a
                <strong> private draft</strong> — nothing is ever published automatically.
              </p>
              <div className="flex flex-wrap gap-2.5 pt-1">
                <button type="button" onClick={openCreate} className="dd-btn-yellow text-sm">
                  <Plus className="w-4 h-4" /> New Opinion
                </button>
                <Link to="/opinions/feed" className="dd-btn-secondary text-sm">
                  Opinion Wall <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/weekly-thought"
                  className="text-sm font-bold text-white underline underline-offset-4 hover:text-[#F7FE53] self-center px-2"
                >
                  Weekly Thought →
                </Link>
              </div>
            </div>
            <div className="lg:col-span-6 flex items-center justify-center lg:justify-end">
              <StickyNoteStack
                label="Click on this to write a new opinion :)"
                count={items.length}
                onClick={openCreate}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-[#0B2559]/15 pb-3">
        <div className="flex flex-wrap gap-2">
          {[
            { key: 'all' as const, label: 'All Notes' },
            { key: 'draft' as const, label: 'Private Drafts' },
            { key: 'published' as const, label: 'Published' },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key)}
              className={`px-4 py-1.5 rounded-lg text-sm font-bold border-2 cursor-pointer transition-colors ${
                filter === tab.key
                  ? 'bg-[#227DFF] text-[#F7FE53] border-[#0B2559] shadow-[2px_2px_0px_#0B2559]'
                  : 'bg-[#FFFDF4] text-[#111827] border-[#0B2559]/40 hover:bg-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <span className="text-xs font-bold text-[#374151]">
          {items.length} {items.length === 1 ? 'note' : 'notes'}
        </span>
      </div>

      {/* Collection */}
      {loading ? (
        <LoadingState label="Gathering your sticky notes..." />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void load()} />
      ) : items.length === 0 ? (
        <EmptyState
          title="Your corkboard is waiting"
          description="Click the sticky-note stack above to write your first opinion. Keep it private or publish it anonymously to everyone except your accepted friends."
          action={
            <button type="button" onClick={openCreate} className="dd-btn-primary">
              <Plus className="w-4 h-4" /> Write first opinion
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {items.map((item, idx) => (
            <StickyNoteCard
              key={item.id}
              item={item}
              rotationClass={rotations[idx % rotations.length]}
              onEdit={openEdit}
              onPublish={(i) => void handlePublish(i)}
              onUnpublish={(i) => void handleUnpublish(i)}
              onShare={(i) => setShareTarget(i)}
              onShareStory={(i) => setStoryTarget(i)}
              onDelete={(i) => setDeleteTarget(i)}
            />
          ))}
        </div>
      )}

      <StickyNoteModal
        open={modalOpen}
        mode="opinion"
        initial={editing}
        saving={saving}
        onClose={() => setModalOpen(false)}
        onSave={handleSave}
        onRemoveExistingImage={handleRemoveImage}
      />

      <StoryShareModal
        open={Boolean(storyTarget)}
        item={storyTarget}
        onClose={() => setStoryTarget(null)}
      />

      {shareTarget && (
        <ShareModal
          open={Boolean(shareTarget)}
          contentType="opinion"
          contentId={shareTarget.id}
          contentTitle={shareTarget.title}
          onClose={() => setShareTarget(null)}
          onChanged={() => void load()}
        />
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete sticky note?"
        description={`"${deleteTarget?.title}" will be permanently removed.`}
        confirmLabel="Delete"
        loading={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  )
}
