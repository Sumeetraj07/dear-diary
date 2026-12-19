import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Calendar, Images, Plus, Share2, Trash2 } from 'lucide-react'
import { api } from '../../services/api'
import { useToast } from '../../context/ToastContext'
import type { MemoryPageItem } from '../../types'
import { PaperStack } from '../../components/PaperStack/PaperStack'
import { StatusBadge } from '../../components/Decorative/StatusBadge'
import { ShareModal } from '../../components/Modals/ShareModal'
import { ConfirmModal } from '../../components/Modals/ConfirmModal'
import { EmptyState, ErrorState, LoadingState } from '../../components/Common/States'
import { formatShortDate } from '../../utils/dates'

export function PagesArchivePage() {
  const { showToast } = useToast()
  const navigate = useNavigate()

  const [tab, setTab] = useState<'mine' | 'shared' | 'public'>('mine')
  const [pages, setPages] = useState<MemoryPageItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [galleryOpen, setGalleryOpen] = useState(true)

  const [shareTarget, setShareTarget] = useState<MemoryPageItem | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<MemoryPageItem | null>(null)
  const [deleting, setDeleting] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res =
        tab === 'mine'
          ? await api.listMyPages()
          : tab === 'shared'
            ? await api.listSharedPages()
            : await api.listPublicPages()
      setPages(res.items)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load memory pages.')
    } finally {
      setLoading(false)
    }
  }, [tab])

  useEffect(() => {
    void load()
  }, [load])

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await api.deletePage(deleteTarget.id)
      showToast('Memory page deleted.', 'success')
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
      {/* Header faithful to Frame 3 */}
      <div className="text-center max-w-3xl mx-auto">
        <div className="dd-blue-pill mb-3">
          <h1 className="font-hand text-5xl sm:text-6xl font-bold leading-none px-3">Pages</h1>
        </div>
        <p className="font-hand text-3xl sm:text-4xl font-bold text-[#9A2B00]">
          Ogni immagine racconta una storia.
        </p>
        <p className="font-note text-lg text-[#7C2D12] mt-1">(Every picture tells a story.)</p>
      </div>

      {/* Signature blue container + interactive stacked paper */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center max-w-5xl mx-auto">
        <div className="lg:col-span-7 dd-blue-panel p-7 sm:p-10 space-y-4">
          <h2 className="font-hand text-4xl sm:text-5xl font-bold text-[#F7FE53] leading-none">
            Your visual memory archive
          </h2>
          <p className="text-white text-sm sm:text-base leading-relaxed">
            Some memories are better expressed through words, others through photographs. A random
            picture from a college day, a sunset from a memorable trip, a familiar face, or a moment
            you wish could last a little longer.
          </p>
          <p className="text-white/95 text-sm leading-relaxed">
            Create your own pages, fill them with photographs, thoughts, little captions, tags, and
            dates. Everything stays strictly private until you share it with a chosen{' '}
            <strong>@username</strong> or explicitly publish it.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link to="/pages/new" className="dd-btn-yellow text-sm">
              <Plus className="w-4 h-4" /> Create Memory Page
            </Link>
            <button
              type="button"
              onClick={() => {
                setGalleryOpen(true)
                document.getElementById('pages-collection')?.scrollIntoView({ behavior: 'smooth' })
              }}
              className="dd-btn-secondary text-sm"
            >
              Browse Scrapbooks
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 flex items-center justify-center">
          <PaperStack
            label="Click to add new pages to write your story ;)"
            count={tab === 'mine' ? pages.length : 0}
            onClick={() => navigate('/pages/new')}
          />
        </div>
      </div>

      {/* Collection Tabs */}
      <section id="pages-collection" className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[#0B2559]/15 pb-3">
          <div className="flex flex-wrap gap-2">
            {[
              { key: 'mine' as const, label: 'My Pages' },
              { key: 'shared' as const, label: 'Shared with Me' },
              { key: 'public' as const, label: 'Published Pages' },
            ].map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={`px-4 py-1.5 rounded-lg text-sm font-bold border-2 cursor-pointer transition-colors ${
                  tab === t.key
                    ? 'bg-[#227DFF] text-[#F7FE53] border-[#0B2559] shadow-[2px_2px_0px_#0B2559]'
                    : 'bg-[#FFFDF4] text-[#111827] border-[#0B2559]/40 hover:bg-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <span className="text-xs font-bold text-[#374151]">
            {pages.length} {pages.length === 1 ? 'page' : 'pages'}
          </span>
        </div>

        {!galleryOpen ? null : loading ? (
          <LoadingState label="Unstacking your memory pages..." />
        ) : error ? (
          <ErrorState message={error} onRetry={() => void load()} />
        ) : pages.length === 0 ? (
          <EmptyState
            title={tab === 'mine' ? 'No memory pages yet' : 'Nothing here yet'}
            description={
              tab === 'mine'
                ? 'Click the blue stacked pages above to create your first scrapbook page and upload real photographs.'
                : tab === 'shared'
                  ? 'When someone shares a private photo page with your @username, it appears here.'
                  : 'Published memory pages will show up in this gallery.'
            }
            action={
              tab === 'mine' ? (
                <Link to="/pages/new" className="dd-btn-primary">
                  <Plus className="w-4 h-4" /> Create first page
                </Link>
              ) : undefined
            }
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7">
            {pages.map((p, idx) => (
              <article
                key={p.id}
                className={`group rounded-xl border-2 border-[#0B2559] bg-white overflow-hidden shadow-[6px_6px_0px_rgba(11,37,89,0.22)] transition-transform hover:-translate-y-1 flex flex-col ${
                  idx % 2 === 0 ? '-rotate-[0.4deg]' : 'rotate-[0.4deg]'
                } hover:rotate-0`}
              >
                <Link to={`/pages/${p.id}`} className="block relative aspect-[4/3] bg-[#3FA2FF] border-b-2 border-[#0B2559] overflow-hidden">
                  {p.cover_url ? (
                    <img
                      src={p.cover_url}
                      alt={p.title}
                      className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-300"
                    />
                  ) : (
                    <div
                      style={{ backgroundColor: p.paper_color || '#3FA2FF' }}
                      className="w-full h-full flex flex-col items-center justify-center p-6 text-center"
                    >
                      <Images className="w-10 h-10 text-white mb-2" />
                      <span className="font-hand text-3xl font-bold text-white drop-shadow">
                        {p.title}
                      </span>
                    </div>
                  )}
                  <span className="absolute bottom-2.5 right-2.5 rounded-full bg-[#F7FE53] text-[#111827] border border-[#0B2559] px-2.5 py-0.5 text-xs font-bold">
                    {p.image_count} {p.image_count === 1 ? 'photo' : 'photos'}
                  </span>
                </Link>

                <div className="p-5 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <StatusBadge
                        status={p.status}
                        visibility={p.visibility}
                        shareCount={p.share_count || 0}
                      />
                      {p.memory_date && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#4B5563]">
                          <Calendar className="w-3.5 h-3.5" /> {formatShortDate(p.memory_date)}
                        </span>
                      )}
                    </div>
                    <Link to={`/pages/${p.id}`}>
                      <h3 className="font-hand text-3xl font-bold text-[#111827] leading-tight group-hover:text-[#227DFF]">
                        {p.title}
                      </h3>
                    </Link>
                    {p.description && (
                      <p className="text-sm text-[#374151] mt-1 line-clamp-2">{p.description}</p>
                    )}
                    {p.tags && p.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-2.5">
                        {p.tags.slice(0, 4).map((tag) => (
                          <span
                            key={tag}
                            className="text-[11px] font-bold bg-[#E0F2FE] text-[#0B2559] border border-[#0B2559]/25 rounded-full px-2 py-0.5"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 pt-3 border-t border-[#111827]/12">
                    <Link to={`/pages/${p.id}`} className="dd-btn-primary text-xs py-1.5 px-3">
                      Open Page
                    </Link>
                    {p.is_owner && (
                      <>
                        <button
                          type="button"
                          onClick={() => setShareTarget(p)}
                          className="dd-btn-secondary text-xs py-1.5 px-3"
                        >
                          <Share2 className="w-3.5 h-3.5" /> Share
                        </button>
                        <button
                          type="button"
                          aria-label="Delete page"
                          onClick={() => setDeleteTarget(p)}
                          className="inline-flex items-center justify-center rounded-lg bg-[#FEE2E2] hover:bg-[#FECACA] border-2 border-[#991B1B]/40 p-1.5 text-[#991B1B] cursor-pointer ml-auto"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {shareTarget && (
        <ShareModal
          open={Boolean(shareTarget)}
          contentType="page"
          contentId={shareTarget.id}
          contentTitle={shareTarget.title}
          onClose={() => setShareTarget(null)}
          onChanged={() => void load()}
        />
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete memory page?"
        description={`"${deleteTarget?.title}" and all ${deleteTarget?.image_count || 0} photographs will be permanently removed.`}
        confirmLabel="Delete page"
        loading={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  )
}
