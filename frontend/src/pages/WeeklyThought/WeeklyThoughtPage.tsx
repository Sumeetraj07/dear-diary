import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'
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

export function WeeklyThoughtPage() {
  const { showToast } = useToast()
  const [items, setItems] = useState<OpinionItem[]>([])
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
      const res = await api.listMyWeeklyThoughts()
      setItems(res.items)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load weekly thoughts.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const openCreate = () => {
    setEditing(null)
    setModalOpen(true)
  }

  const handleSave = async (data: {
    title: string
    content: string
    note_color: string
    week_label?: string
    publishNow: boolean
    newFiles: File[]
    song: NoteSong | null
    completely_anonymous: boolean
    tagged_usernames: string[]
  }) => {
    setSaving(true)
    try {
      if (editing) {
        let updated = await api.updateWeeklyThought(editing.id, {
          title: data.title,
          content: data.content,
          note_color: data.note_color,
          week_label: data.week_label,
          song: data.song,
          completely_anonymous: data.completely_anonymous,
          tagged_usernames: data.tagged_usernames,
        })
        if (data.publishNow && updated.status !== 'published') {
          updated = await api.publishWeeklyThought(updated.id)
        }
        if (data.newFiles.length > 0) {
          await uploadNoteImages('weekly_thought', updated.id, data.newFiles)
        }
        showToast('Weekly thought updated!', 'success')
      } else {
        const created = await api.createWeeklyThought({
          title: data.title,
          content: data.content,
          note_color: data.note_color,
          week_label: data.week_label,
          song: data.song,
          completely_anonymous: data.completely_anonymous,
          tagged_usernames: data.tagged_usernames,
        })
        if (data.newFiles.length > 0) {
          await uploadNoteImages('weekly_thought', created.id, data.newFiles)
        }
        if (data.publishNow) {
          await api.publishWeeklyThought(created.id)
          showToast('Weekly thought published to the wall!', 'success')
        } else {
          showToast('Saved privately on your sticky pad!', 'success')
        }
      }
      setModalOpen(false)
      await load()
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Save failed.', 'error')
    } finally {
      setSaving(false)
    }
  }

  const handleRemoveImage = async (noteId: string, imageId: string) => {
    await api.deleteNoteImage('weekly_thought', noteId, imageId)
    showToast('Photo removed.', 'info')
    await load()
  }

  const handlePublish = async (item: OpinionItem) => {
    try {
      await api.publishWeeklyThought(item.id)
      showToast('Published! Friends see @username; others see Anonymous.', 'success')
      await load()
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Publish failed.', 'error')
    }
  }

  const handleUnpublish = async (item: OpinionItem) => {
    try {
      await api.unpublishWeeklyThought(item.id)
      showToast('Moved back to private.', 'info')
      await load()
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unpublish failed.', 'error')
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await api.deleteWeeklyThought(deleteTarget.id)
      showToast('Weekly thought deleted.', 'success')
      setDeleteTarget(null)
      await load()
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed.', 'error')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="dd-shell py-8 sm:py-12 space-y-10 animate-dd-fade">
      {/* Direct homage to Frame 2 ("Weekly thought") */}
      <div className="relative max-w-5xl mx-auto">
        <CurvedArrowLeft className="hidden lg:block absolute -left-8 xl:-left-14 top-6 w-32 h-56 pointer-events-none opacity-80" />
        <CurvedArrowRight className="hidden lg:block absolute -right-8 xl:-right-14 top-20 w-32 h-52 pointer-events-none opacity-80" />

        <div className="text-center mb-8">
          <div className="dd-blue-pill mb-3">
            <h1 className="font-hand text-5xl sm:text-6xl font-bold leading-none px-3">
              Weekly Thought
            </h1>
          </div>
          <p className="font-hand text-3xl text-[#9A2B00]">
            Non tutte le verità piacciono a tutti.
          </p>
        </div>

        <div className="dd-blue-panel p-6 sm:p-10 lg:p-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 space-y-4">
              <h2 className="font-hand text-5xl font-bold text-[#F7FE53] leading-none">
                Say it out loud.
              </h2>
              <p className="text-white text-base sm:text-lg leading-relaxed font-medium">
                Click on the sticky pads to write down your thoughts, because thoughts are meant to
                be said out loud. Keep them strictly private, or publish them to share with the
                Opinion Wall under the same friend-only identity privacy.
              </p>
              <div className="flex flex-wrap gap-3 pt-2">
                <button type="button" onClick={openCreate} className="dd-btn-yellow text-sm">
                  <Plus className="w-4 h-4" /> Write a Thought
                </button>
                <Link to="/opinions/feed" className="dd-btn-secondary text-sm">
                  See Published Wall
                </Link>
              </div>
            </div>

            <div className="lg:col-span-6 flex items-center justify-center lg:justify-end">
              <StickyNoteStack
                label="Click on this to write your thoughts :)"
                count={items.length}
                baseColor="#C4FFF9"
                onClick={openCreate}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Saved Weekly Thoughts */}
      <section className="space-y-5">
        <div className="flex items-center justify-between border-b-2 border-[#0B2559]/15 pb-3">
          <h2 className="font-hand text-4xl font-bold text-[#111827]">
            Your Saved Sticky Notes ({items.length})
          </h2>
          <Link to="/opinions" className="text-xs font-bold text-[#1562D8] hover:underline">
            Switch to Opinions →
          </Link>
        </div>

        {loading ? (
          <LoadingState label="Opening your sticky pad..." />
        ) : error ? (
          <ErrorState message={error} onRetry={() => void load()} />
        ) : items.length === 0 ? (
          <EmptyState
            title="No weekly thoughts yet"
            description="Every note you save persists permanently in your diary database — refresh anytime and it stays right here."
            action={
              <button type="button" onClick={openCreate} className="dd-btn-primary">
                <Plus className="w-4 h-4" /> Write first weekly thought
              </button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {items.map((item, idx) => (
              <StickyNoteCard
                key={item.id}
                item={item}
                rotationClass={idx % 2 === 0 ? '-rotate-[0.6deg]' : 'rotate-[0.7deg]'}
                onEdit={(i) => {
                  setEditing(i)
                  setModalOpen(true)
                }}
                onPublish={(i) => void handlePublish(i)}
                onUnpublish={(i) => void handleUnpublish(i)}
                onShare={(i) => setShareTarget(i)}
                onShareStory={(i) => setStoryTarget(i)}
                onDelete={(i) => setDeleteTarget(i)}
              />
            ))}
          </div>
        )}
      </section>

      <StickyNoteModal
        open={modalOpen}
        mode="weekly_thought"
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
          contentType="weekly_thought"
          contentId={shareTarget.id}
          contentTitle={shareTarget.title}
          onClose={() => setShareTarget(null)}
          onChanged={() => void load()}
        />
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete weekly thought?"
        description={`"${deleteTarget?.title}" will be permanently removed.`}
        confirmLabel="Delete"
        loading={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  )
}
