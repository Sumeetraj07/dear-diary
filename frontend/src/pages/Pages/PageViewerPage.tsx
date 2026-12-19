import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Calendar, Edit3, Share2, Trash2 } from 'lucide-react'
import { api } from '../../services/api'
import { useToast } from '../../context/ToastContext'
import type { MemoryPageItem } from '../../types'
import { StatusBadge } from '../../components/Decorative/StatusBadge'
import { ScrapbookGallery } from '../../components/ImageGallery/ScrapbookGallery'
import { ShareModal } from '../../components/Modals/ShareModal'
import { ConfirmModal } from '../../components/Modals/ConfirmModal'
import { ErrorState, LoadingState } from '../../components/Common/States'
import { formatShortDate } from '../../utils/dates'

export function PageViewerPage() {
  const { pageId = '' } = useParams()
  const navigate = useNavigate()
  const { showToast } = useToast()

  const [page, setPage] = useState<MemoryPageItem | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [shareOpen, setShareOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setPage(await api.getPage(pageId))
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'This memory page does not exist or you no longer have access.',
      )
    } finally {
      setLoading(false)
    }
  }, [pageId])

  useEffect(() => {
    void load()
  }, [load])

  const handleDelete = async () => {
    if (!page) return
    setDeleting(true)
    try {
      await api.deletePage(page.id)
      showToast('Memory page deleted.', 'success')
      navigate('/pages')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed.', 'error')
    } finally {
      setDeleting(false)
    }
  }

  if (loading) {
    return (
      <div className="dd-shell py-14">
        <LoadingState label="Opening scrapbook page..." />
      </div>
    )
  }

  if (error || !page) {
    return (
      <div className="dd-shell py-14 text-center space-y-4">
        <ErrorState message={error || 'Page not found.'} />
        <Link to="/pages" className="dd-btn-secondary inline-flex">
          <ArrowLeft className="w-4 h-4" /> Back to Pages
        </Link>
      </div>
    )
  }

  return (
    <div className="dd-shell py-8 sm:py-12 max-w-6xl mx-auto space-y-8 animate-dd-fade">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to="/pages" className="dd-btn-secondary text-sm py-1.5 px-3">
          <ArrowLeft className="w-4 h-4" /> Back to Pages
        </Link>
        {page.is_owner && (
          <div className="flex flex-wrap gap-2">
            <Link to={`/pages/${page.id}/edit`} className="dd-btn-secondary text-sm py-1.5 px-3">
              <Edit3 className="w-4 h-4" /> Edit & Upload Photos
            </Link>
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              className="dd-btn-secondary text-sm py-1.5 px-3"
            >
              <Share2 className="w-4 h-4" /> Share
            </button>
            <button
              type="button"
              onClick={() => setDeleteOpen(true)}
              aria-label="Delete page"
              className="dd-btn-danger text-sm py-1.5 px-3"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Scrapbook header */}
      <header className="dd-blue-panel p-7 sm:p-10 space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <StatusBadge
            status={page.status}
            visibility={page.visibility}
            shareCount={page.share_count || 0}
          />
          {page.memory_date && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#0D4299]/60 border border-white/30 px-3 py-0.5 text-xs font-bold text-[#F7FE53]">
              <Calendar className="w-3.5 h-3.5" /> {formatShortDate(page.memory_date)}
            </span>
          )}
          <span className="text-xs font-bold text-white/90">by @{page.author_username}</span>
        </div>

        <h1 className="font-hand text-5xl sm:text-6xl font-bold text-[#F7FE53] leading-tight break-words">
          {page.title}
        </h1>
        {page.description && (
          <p className="text-white text-base sm:text-lg leading-relaxed max-w-3xl whitespace-pre-wrap">
            {page.description}
          </p>
        )}
        {page.tags && page.tags.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-2">
            {page.tags.map((tag) => (
              <span
                key={tag}
                className="rounded-full bg-[#B8FFF7] text-[#0B2559] border border-[#0B2559] px-3 py-0.5 text-xs font-bold"
              >
                #{tag}
              </span>
            ))}
          </div>
        )}
      </header>

      <ScrapbookGallery images={page.images || []} />

      <ShareModal
        open={shareOpen}
        contentType="page"
        contentId={page.id}
        contentTitle={page.title}
        onClose={() => setShareOpen(false)}
        onChanged={() => void load()}
      />

      <ConfirmModal
        open={deleteOpen}
        title="Delete memory page?"
        description={`"${page.title}" and all ${page.image_count} photographs will be permanently deleted.`}
        confirmLabel="Delete page"
        loading={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteOpen(false)}
      />
    </div>
  )
}
