import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Ban, Flag, X } from 'lucide-react'
import type { OpinionItem, ReportReason } from '../../types'

interface ReportModalProps {
  open: boolean
  item: OpinionItem | null
  submitting?: boolean
  onClose: () => void
  onSubmit: (payload: { reason: ReportReason; details: string; alsoBlock: boolean }) => Promise<void>
}

const REASONS: Array<{ key: ReportReason; label: string }> = [
  { key: 'harassment', label: 'Harassment or bullying' },
  { key: 'hate_speech', label: 'Hate speech or slurs' },
  { key: 'explicit', label: 'Explicit / inappropriate content' },
  { key: 'spam', label: 'Spam or scam' },
  { key: 'self_harm', label: 'Self-harm or dangerous content' },
  { key: 'other', label: 'Other safety concern' },
]

export function ReportModal({
  open,
  item,
  submitting = false,
  onClose,
  onSubmit,
}: ReportModalProps) {
  const [reason, setReason] = useState<ReportReason>('harassment')
  const [details, setDetails] = useState('')
  const [alsoBlock, setAlsoBlock] = useState(false)

  useEffect(() => {
    if (open) {
      setReason('harassment')
      setDetails('')
      setAlsoBlock(false)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [open])

  if (!open || !item) return null

  return createPortal(
    <div
      className="fixed inset-0 z-[90] h-[100dvh] w-screen flex items-center justify-center p-3 sm:p-4 bg-[#0B2559]/70 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Report inappropriate note"
      onClick={onClose}
    >
      <div
        className="animate-dd-paper dd-paper-card w-full max-w-md p-4 sm:p-6 max-h-[92dvh] overflow-y-auto space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-[#991B1B] flex items-center gap-1.5">
              <Flag className="w-3.5 h-3.5" /> Safety Report
            </p>
            <h3 className="font-hand text-3xl sm:text-4xl font-bold text-[#111827] leading-none mt-0.5">
              Report this note
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report dialog"
            className="rounded-lg border-2 border-[#111827] p-1 hover:bg-[#F3F4F6] cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="rounded-lg bg-[#F9FAFB] border border-[#0B2559]/20 px-3 py-2 text-xs text-[#374151]">
          <p className="font-bold text-[#111827] truncate">{item.title}</p>
          <p className="text-[11px] text-[#4B5563] mt-0.5">
            Posted by {item.author_status === 'anonymous' ? 'Anonymous' : item.author_display}
          </p>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wide text-[#374151]">
            Why are you reporting this?
          </p>
          <div className="space-y-1.5">
            {REASONS.map((opt) => (
              <label
                key={opt.key}
                className={`flex items-center gap-2.5 rounded-lg border-2 px-3 py-2 text-xs sm:text-sm font-semibold cursor-pointer transition-colors ${
                  reason === opt.key
                    ? 'border-[#0B2559] bg-[#FEF3C7] text-[#111827]'
                    : 'border-[#0B2559]/20 bg-white text-[#374151] hover:bg-[#F9FAFB]'
                }`}
              >
                <input
                  type="radio"
                  name="report-reason"
                  checked={reason === opt.key}
                  onChange={() => setReason(opt.key)}
                  className="accent-[#DC2626] w-4 h-4 shrink-0"
                />
                <span>{opt.label}</span>
              </label>
            ))}
          </div>
        </div>

        <div>
          <label htmlFor="report-details" className="block text-xs font-bold text-[#374151] mb-1">
            Additional details <span className="font-normal">(optional)</span>
          </label>
          <textarea
            id="report-details"
            rows={2}
            maxLength={500}
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            placeholder="Share any context that helps us review this..."
            className="dd-input text-sm py-2 resize-y"
          />
        </div>

        <label className="flex items-start gap-2.5 rounded-lg bg-[#FEE2E2]/70 border border-[#991B1B]/35 p-3 cursor-pointer">
          <input
            type="checkbox"
            checked={alsoBlock}
            onChange={(e) => setAlsoBlock(e.target.checked)}
            className="mt-0.5 w-4 h-4 accent-[#DC2626] shrink-0"
          />
          <span className="text-xs text-[#7F1D1D] leading-relaxed">
            <strong className="inline-flex items-center gap-1">
              <Ban className="w-3.5 h-3.5" /> Also block this author
            </strong>{' '}
            — hides all of their posts from your Opinion Wall without revealing anonymous
            identities.
          </span>
        </label>

        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="dd-btn-secondary py-2 text-sm"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => void onSubmit({ reason, details: details.trim(), alsoBlock })}
            className="dd-btn-danger py-2 text-sm"
          >
            <Flag className="w-4 h-4" />
            {submitting ? 'Submitting...' : alsoBlock ? 'Report & Block' : 'Submit Report'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
