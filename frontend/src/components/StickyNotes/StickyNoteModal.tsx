import { useEffect, useState } from 'react'
import { Globe, Lock, X } from 'lucide-react'
import type { OpinionItem } from '../../types'
import { NOTE_COLORS } from '../../utils/validation'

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
  }) => Promise<void>
}

export function StickyNoteModal({
  open,
  mode,
  initial,
  saving = false,
  onClose,
  onSave,
}: StickyNoteModalProps) {
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [noteColor, setNoteColor] = useState<string>('#B8FFF7')
  const [weekLabel, setWeekLabel] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setTitle(initial?.title || '')
      setContent(initial?.content || '')
      setNoteColor(initial?.note_color || (mode === 'weekly_thought' ? '#C4FFF9' : '#B8FFF7'))
      setWeekLabel(initial?.week_label || '')
      setError(null)
    }
  }, [open, initial, mode])

  if (!open) return null

  const submit = async (publishNow: boolean) => {
    if (!title.trim()) {
      setError('Please add a heading for your sticky note.')
      return
    }
    if (!content.trim()) {
      setError('Write down your thought before saving.')
      return
    }
    setError(null)
    await onSave({
      title: title.trim(),
      content: content.trim(),
      note_color: noteColor,
      week_label: mode === 'weekly_thought' ? weekLabel.trim() || undefined : undefined,
      publishNow,
    })
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-[#0B2559]/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={initial ? 'Edit sticky note' : 'New sticky note'}
    >
      <div
        style={{ backgroundColor: noteColor }}
        className="animate-dd-paper w-full max-w-xl rounded-xl border-2 border-[#0B2559] p-6 sm:p-7 shadow-[10px_10px_0px_rgba(11,37,89,0.35)] max-h-[92vh] overflow-y-auto"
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
            <label htmlFor="sticky-content" className="block text-sm font-bold text-[#111827] mb-1">
              Your thought
            </label>
            <textarea
              id="sticky-content"
              rows={6}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              maxLength={5000}
              placeholder="Write freely. Nothing is published unless you explicitly choose to publish it."
              className="dd-input resize-y leading-relaxed"
            />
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

          <div className="rounded-lg bg-white/70 border border-[#0B2559]/25 p-3 text-xs text-[#1F2937] leading-relaxed">
            <strong>Privacy reminder:</strong> Published notes appear on the Opinion Wall. Accepted
            friends can see your username; everyone else sees <strong>Anonymous</strong> (enforced
            by the backend API).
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
    </div>
  )
}
