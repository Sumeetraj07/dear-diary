import { Loader2, AlertTriangle, Sparkles } from 'lucide-react'

export function LoadingState({ label = 'Loading...' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <div className="dd-paper-card px-8 py-6 inline-flex items-center gap-3">
        <Loader2 className="w-5 h-5 animate-spin text-[#227DFF]" />
        <span className="font-semibold text-[#111827]">{label}</span>
      </div>
    </div>
  )
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string
  description: string
  action?: React.ReactNode
}) {
  return (
    <div className="dd-paper-card p-8 md:p-10 text-center max-w-xl mx-auto">
      <div className="w-12 h-12 rounded-full bg-[#B8FFF7] border-2 border-[#111827] flex items-center justify-center mx-auto mb-4">
        <Sparkles className="w-6 h-6 text-[#0B2559]" />
      </div>
      <h3 className="font-hand text-3xl md:text-4xl font-bold text-[#111827] mb-2">{title}</h3>
      <p className="text-[#374151] text-sm md:text-base leading-relaxed mb-5">{description}</p>
      {action}
    </div>
  )
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string
  onRetry?: () => void
}) {
  return (
    <div className="bg-[#FEF2F2] border-2 border-[#991B1B] rounded-xl p-6 max-w-xl mx-auto text-center shadow-[4px_4px_0px_rgba(153,27,27,0.2)]">
      <AlertTriangle className="w-7 h-7 text-[#DC2626] mx-auto mb-2" />
      <p className="font-semibold text-[#7F1D1D] mb-4">{message}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="dd-btn-secondary">
          Try again
        </button>
      )}
    </div>
  )
}
