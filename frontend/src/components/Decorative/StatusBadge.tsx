import { Globe, Lock, Users, FileEdit } from 'lucide-react'
import type { ContentStatus, ContentVisibility } from '../../types'

export function StatusBadge({
  status,
  visibility,
  shareCount = 0,
}: {
  status: ContentStatus
  visibility?: ContentVisibility
  shareCount?: number
}) {
  if (status === 'published' && visibility === 'public') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#B8FFF7] text-[#0B2559] border border-[#0B2559] px-2.5 py-0.5 text-xs font-bold">
        <Globe className="w-3 h-3" /> Published
      </span>
    )
  }
  if (status === 'published' && visibility !== 'public') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#E0E7FF] text-[#1E3A8A] border border-[#1E3A8A] px-2.5 py-0.5 text-xs font-bold">
        <Users className="w-3 h-3" /> Published ({visibility})
      </span>
    )
  }
  if (visibility === 'shared' || shareCount > 0) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#FFE4B5] text-[#7C2D12] border border-[#7C2D12] px-2.5 py-0.5 text-xs font-bold">
        <Users className="w-3 h-3" /> Shared{shareCount > 0 ? ` (${shareCount})` : ''}
      </span>
    )
  }
  if (status === 'draft' && visibility === 'private') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#F3F4F6] text-[#1F2937] border border-[#374151] px-2.5 py-0.5 text-xs font-bold">
        <Lock className="w-3 h-3" /> Private Draft
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[#F3F4F6] text-[#1F2937] border border-[#374151] px-2.5 py-0.5 text-xs font-bold">
      <FileEdit className="w-3 h-3" /> Draft
    </span>
  )
}
