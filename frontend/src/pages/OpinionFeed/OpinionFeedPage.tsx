import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { EyeOff, Search, StickyNote, Users } from 'lucide-react'
import { api } from '../../services/api'
import { useDebounce } from '../../hooks/useDebounce'
import { useToast } from '../../context/ToastContext'
import type { OpinionItem, ReactionType, ReportReason } from '../../types'
import { StickyNoteCard } from '../../components/StickyNotes/StickyNoteCard'
import { StoryShareModal } from '../../components/Modals/StoryShareModal'
import { ReportModal } from '../../components/Modals/ReportModal'
import { ConfirmModal } from '../../components/Modals/ConfirmModal'
import { EmptyState, ErrorState, LoadingState } from '../../components/Common/States'

/**
 * Community Opinion Wall situated between Opinions and Story Time.
 * Non-friends ALWAYS see "Anonymous" — enforced strictly by the backend API response.
 */
export function OpinionFeedPage() {
  const { showToast } = useToast()
  const [source, setSource] = useState<'opinions' | 'weekly'>('opinions')
  const [scope, setScope] = useState<'all' | 'friends' | 'mine'>('all')
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebounce(search, 300)

  const [items, setItems] = useState<OpinionItem[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [storyTarget, setStoryTarget] = useState<OpinionItem | null>(null)
  const [reportTarget, setReportTarget] = useState<OpinionItem | null>(null)
  const [reportSubmitting, setReportSubmitting] = useState(false)
  const [blockTarget, setBlockTarget] = useState<OpinionItem | null>(null)
  const [blocking, setBlocking] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const params = { scope, q: debouncedSearch.trim() || undefined, limit: 60 }
      const res =
        source === 'opinions'
          ? await api.opinionsFeed(params)
          : await api.weeklyThoughtsFeed(params)
      setItems(res.items)
      setTotal(res.total)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load the Opinion Wall.')
    } finally {
      setLoading(false)
    }
  }, [source, scope, debouncedSearch])

  useEffect(() => {
    void load()
  }, [load])

  const handleReact = async (item: OpinionItem, reaction: ReactionType) => {
    try {
      const summary =
        item.content_type === 'opinion'
          ? await api.reactOpinion(item.id, reaction)
          : await api.reactWeeklyThought(item.id, reaction)
      setItems((prev) =>
        prev.map((row) => (row.id === item.id ? { ...row, reactions: summary } : row)),
      )
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update reaction.', 'error')
    }
  }

  const handleUnpublish = async (item: OpinionItem) => {
    try {
      if (item.content_type === 'opinion') {
        await api.unpublishOpinion(item.id)
      } else {
        await api.unpublishWeeklyThought(item.id)
      }
      showToast('Moved back to your private drafts.', 'info')
      void load()
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Action failed.', 'error')
    }
  }

  const handleReportSubmit = async (payload: {
    reason: ReportReason
    details: string
    alsoBlock: boolean
  }) => {
    if (!reportTarget) return
    setReportSubmitting(true)
    try {
      const res = await api.reportNote(reportTarget.content_type, reportTarget.id, {
        reason: payload.reason,
        details: payload.details || undefined,
      })
      if (payload.alsoBlock) {
        await api.blockNoteAuthor(reportTarget.content_type, reportTarget.id)
        showToast('Reported & blocked. Their posts are hidden from your feed.', 'success')
        setReportTarget(null)
        void load()
      } else {
        showToast(res.message, 'success')
        setReportTarget(null)
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not submit report.', 'error')
    } finally {
      setReportSubmitting(false)
    }
  }

  const handleConfirmBlock = async () => {
    if (!blockTarget) return
    setBlocking(true)
    try {
      const res = await api.blockNoteAuthor(blockTarget.content_type, blockTarget.id)
      showToast(res.message, 'info')
      setBlockTarget(null)
      void load()
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not block author.', 'error')
    } finally {
      setBlocking(false)
    }
  }

  const rotations = ['-rotate-[0.6deg]', 'rotate-[0.7deg]', '-rotate-[0.3deg]', 'rotate-[0.8deg]']

  return (
    <div className="dd-shell py-8 sm:py-12 space-y-8 animate-dd-fade">
      <div className="text-center max-w-3xl mx-auto">
        <div className="dd-blue-pill mb-3">
          <h1 className="font-hand text-5xl sm:text-6xl font-bold leading-none px-3">
            Opinion Wall
          </h1>
        </div>
        <p className="font-hand text-3xl font-bold text-[#9A2B00]">
          Different minds, unfiltered perspectives.
        </p>
        <div className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#FFFDF4] border-2 border-[#0B2559] px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#111827] shadow-[3px_3px_0px_rgba(11,37,89,0.18)]">
          <EyeOff className="w-4 h-4 text-[#227DFF] shrink-0" />
          <span>
            Authors appear as <strong>@username</strong> only to accepted friends (and themselves).
            Everyone else sees <strong>Anonymous</strong> — stripped at the API level.
          </span>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="dd-blue-panel p-4 sm:p-5 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSource('opinions')}
            className={`px-3.5 py-1.5 rounded-lg text-sm font-bold border-2 cursor-pointer ${
              source === 'opinions'
                ? 'bg-[#F7FE53] text-[#111827] border-[#0B2559]'
                : 'bg-[#0D4299]/60 text-white border-white/30 hover:bg-[#0D4299]'
            }`}
          >
            Opinions
          </button>
          <button
            type="button"
            onClick={() => setSource('weekly')}
            className={`px-3.5 py-1.5 rounded-lg text-sm font-bold border-2 cursor-pointer ${
              source === 'weekly'
                ? 'bg-[#F7FE53] text-[#111827] border-[#0B2559]'
                : 'bg-[#0D4299]/60 text-white border-white/30 hover:bg-[#0D4299]'
            }`}
          >
            Weekly Thoughts
          </button>

          <span className="hidden sm:inline-block w-px h-6 bg-white/30 mx-1" />

          {[
            { key: 'all' as const, label: 'All Published' },
            { key: 'friends' as const, label: 'Friends', icon: Users },
            { key: 'mine' as const, label: 'Mine' },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setScope(tab.key)}
              className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-bold border-2 cursor-pointer ${
                scope === tab.key
                  ? 'bg-[#B8FFF7] text-[#0B2559] border-[#0B2559]'
                  : 'bg-white/15 text-white border-white/30 hover:bg-white/25'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-[#4B5563] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search titles or text..."
            className="dd-input pl-9 py-2 text-sm"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-bold text-[#374151]">
          Showing {items.length} of {total} published{' '}
          {source === 'opinions' ? 'opinions' : 'weekly thoughts'}
        </p>
        <Link
          to={source === 'opinions' ? '/opinions' : '/weekly-thought'}
          className="text-xs font-bold text-[#1562D8] hover:underline flex items-center gap-1"
        >
          <StickyNote className="w-3.5 h-3.5" /> Write your own →
        </Link>
      </div>

      {loading ? (
        <LoadingState label="Reading the Opinion Wall..." />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void load()} />
      ) : items.length === 0 ? (
        <EmptyState
          title="No published notes here yet"
          description={
            scope === 'friends'
              ? 'None of your accepted friends have published notes here yet.'
              : 'Be the first to share a perspective from your sticky-note studio!'
          }
          action={
            <Link
              to={source === 'opinions' ? '/opinions' : '/weekly-thought'}
              className="dd-btn-primary"
            >
              Go to {source === 'opinions' ? 'Opinions' : 'Weekly Thought'}
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {items.map((item, idx) => (
            <StickyNoteCard
              key={item.id}
              item={item}
              rotationClass={rotations[idx % rotations.length]}
              onReact={(i, r) => void handleReact(i, r)}
              onShareStory={(i) => setStoryTarget(i)}
              onReport={!item.is_owner ? (i) => setReportTarget(i) : undefined}
              onBlockAuthor={!item.is_owner ? (i) => setBlockTarget(i) : undefined}
              onUnpublish={item.is_owner ? (i) => void handleUnpublish(i) : undefined}
            />
          ))}
        </div>
      )}

      <StoryShareModal
        open={Boolean(storyTarget)}
        item={storyTarget}
        onClose={() => setStoryTarget(null)}
      />

      <ReportModal
        open={Boolean(reportTarget)}
        item={reportTarget}
        submitting={reportSubmitting}
        onClose={() => setReportTarget(null)}
        onSubmit={handleReportSubmit}
      />

      <ConfirmModal
        open={Boolean(blockTarget)}
        title="Block this author?"
        description="Their public opinions and thoughts will be hidden from your feed, and any friendship or shares between you will be removed. Anonymous authors stay strictly Anonymous. You can unblock anytime from your Profile."
        confirmLabel="Block author"
        danger
        loading={blocking}
        onCancel={() => setBlockTarget(null)}
        onConfirm={() => void handleConfirmBlock()}
      />
    </div>
  )
}
