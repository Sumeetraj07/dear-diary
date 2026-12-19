import { useEffect, useState } from 'react'
import { BookOpen, Globe, Lock, Users, X } from 'lucide-react'
import type { ChapterItem, StoryItem } from '../../types'

interface PublishStoryModalProps {
  open: boolean
  story: StoryItem
  chapters: ChapterItem[]
  publishing?: boolean
  onClose: () => void
  onConfirm: (data: {
    title: string
    description: string
    visibility: 'public' | 'shared' | 'private'
  }) => Promise<void>
}

export function PublishStoryModal({
  open,
  story,
  chapters,
  publishing = false,
  onClose,
  onConfirm,
}: PublishStoryModalProps) {
  const [title, setTitle] = useState(story.title)
  const [description, setDescription] = useState(story.description)
  const [visibility, setVisibility] = useState<'public' | 'shared' | 'private'>('public')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setTitle(story.title)
      setDescription(story.description)
      setVisibility(story.visibility === 'private' ? 'public' : story.visibility)
      setError(null)
    }
  }, [open, story])

  if (!open) return null

  const submit = async () => {
    if (!title.trim()) {
      setError('Give your Story Time collection a title before publishing.')
      return
    }
    setError(null)
    await onConfirm({
      title: title.trim(),
      description: description.trim(),
      visibility,
    })
  }

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-[#0B2559]/65 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Publish Story Collection"
    >
      <div className="animate-dd-paper dd-paper-card w-full max-w-xl p-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-[#227DFF]">
              Story Time · Publish Collection
            </p>
            <h3 className="font-hand text-4xl font-bold text-[#111827] leading-none mt-1">
              Publish your story
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close publish modal"
            className="rounded-lg border-2 border-[#111827] p-1 hover:bg-[#F3F4F6] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <label htmlFor="pub-story-title" className="block text-sm font-bold text-[#111827] mb-1">
              Story collection title
            </label>
            <input
              id="pub-story-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={180}
              className="dd-input font-semibold"
            />
          </div>

          <div>
            <label htmlFor="pub-story-desc" className="block text-sm font-bold text-[#111827] mb-1">
              Description <span className="font-normal text-[#4B5563]">(optional)</span>
            </label>
            <textarea
              id="pub-story-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={2000}
              placeholder="A brief introduction to this story..."
              className="dd-input resize-y"
            />
          </div>

          <div>
            <p className="text-sm font-bold text-[#111827] mb-2">Visibility</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {[
                {
                  key: 'public' as const,
                  label: 'Public',
                  sub: 'Visible to signed-in readers',
                  icon: Globe,
                },
                {
                  key: 'shared' as const,
                  label: 'Shared only',
                  sub: 'Only invited @usernames',
                  icon: Users,
                },
                {
                  key: 'private' as const,
                  label: 'Private',
                  sub: 'Only you can read',
                  icon: Lock,
                },
              ].map((opt) => {
                const Icon = opt.icon
                const active = visibility === opt.key
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setVisibility(opt.key)}
                    className={`rounded-lg border-2 p-2.5 text-left transition-all cursor-pointer ${
                      active
                        ? 'bg-[#227DFF] text-white border-[#0B2559] shadow-[3px_3px_0px_#0B2559]'
                        : 'bg-white text-[#111827] border-[#111827]/30 hover:border-[#111827]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-bold text-xs">
                      <Icon className="w-3.5 h-3.5" /> {opt.label}
                    </div>
                    <p
                      className={`text-[11px] mt-1 ${
                        active ? 'text-white/90' : 'text-[#4B5563]'
                      }`}
                    >
                      {opt.sub}
                    </p>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Chapters included preview */}
          <div className="rounded-lg bg-[#E0F2FE] border-2 border-[#0B2559]/40 p-3.5">
            <p className="text-xs font-bold uppercase tracking-wide text-[#0B2559] flex items-center gap-1.5 mb-2">
              <BookOpen className="w-3.5 h-3.5" /> Chapters in this collection ({chapters.length})
            </p>
            {chapters.length === 0 ? (
              <p className="text-xs text-[#374151] italic">
                No chapters added yet — you can publish now or add chapters first.
              </p>
            ) : (
              <ol className="space-y-1.5 max-h-40 overflow-y-auto text-sm">
                {chapters.map((ch, idx) => (
                  <li
                    key={ch.id}
                    className="flex items-center gap-2 bg-white/80 rounded px-2.5 py-1.5 border border-[#0B2559]/15"
                  >
                    <span className="text-xs font-bold text-[#227DFF] shrink-0">
                      Ch. {idx + 1}
                    </span>
                    <span className="font-semibold text-[#111827] truncate">{ch.title}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>

          {error && (
            <p className="text-sm font-bold text-[#991B1B] bg-[#FEE2E2] border border-[#991B1B] rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button type="button" onClick={onClose} disabled={publishing} className="dd-btn-secondary">
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void submit()}
              disabled={publishing}
              className="dd-btn-primary"
            >
              <Globe className="w-4 h-4" />
              {publishing ? 'Publishing...' : 'Confirm & Publish'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
