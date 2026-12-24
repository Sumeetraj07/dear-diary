import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  Bell,
  BookOpen,
  Copy,
  Check,
  Images,
  MessageSquareQuote,
  Share2,
  StickyNote,
  Users,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { api } from '../../services/api'
import type { DashboardSummary } from '../../types'
import { StickyNoteStack } from '../../components/StickyNotes/StickyNoteStack'
import { PaperStack } from '../../components/PaperStack/PaperStack'
import { StatusBadge } from '../../components/Decorative/StatusBadge'
import { ErrorState, LoadingState } from '../../components/Common/States'
import { formatRelativeTime } from '../../utils/dates'

export function DashboardPage() {
  const { user } = useAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const [summary, setSummary] = useState<DashboardSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [inviteUrl, setInviteUrl] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const load = async () => {
    setLoading(true)
    setError(null)
    try {
      setSummary(await api.dashboardSummary())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your diary.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const makeInvite = async () => {
    try {
      const res = await api.createInvite('Come write with me on Dear Diary!')
      setInviteUrl(res.invite_url)
      await navigator.clipboard.writeText(res.invite_url)
      setCopied(true)
      showToast('Invite link copied to clipboard!', 'success')
      window.setTimeout(() => setCopied(false), 2500)
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not create invite link.', 'error')
    }
  }

  if (loading) {
    return (
      <div className="dd-shell py-14">
        <LoadingState label="Loading your personal diary..." />
      </div>
    )
  }

  if (error || !summary) {
    return (
      <div className="dd-shell py-14">
        <ErrorState message={error || 'Unable to load dashboard.'} onRetry={() => void load()} />
      </div>
    )
  }

  const c = summary.counts

  return (
    <div className="dd-shell py-8 sm:py-12 space-y-10 animate-dd-fade">
      {/* Personal Welcome Banner */}
      <section className="dd-blue-panel p-6 sm:p-9 lg:p-10">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            {user?.avatar_url && (
              <img
                src={user.avatar_url}
                alt={`@${user.username}`}
                className="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-cover border-2 border-[#0B2559] shadow-[3px_3px_0px_#0B2559] shrink-0"
              />
            )}
            <div>
              <p className="font-note text-lg text-[#F7FE53]">
                Prima che diventi un ricordo · @{user?.username}
              </p>
              <h1 className="font-hand text-5xl sm:text-6xl font-bold text-white leading-tight mt-1">
                Welcome back, {user?.display_name}
              </h1>
              <p className="text-white/95 text-sm sm:text-base mt-2 max-w-2xl leading-relaxed">
                Your thoughts, drafts, stories, and photo pages remain strictly private until you
                choose to publish or share them with a specific <strong>@username</strong>.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5 shrink-0">
            <Link to="/opinions" className="dd-btn-yellow text-sm">
              <StickyNote className="w-4 h-4" /> New Opinion
            </Link>
            <Link to="/stories" className="dd-btn-secondary text-sm">
              <BookOpen className="w-4 h-4" /> Story Time
            </Link>
            <button type="button" onClick={() => void makeInvite()} className="dd-btn-secondary text-sm">
              {copied ? <Check className="w-4 h-4 text-[#047857]" /> : <Copy className="w-4 h-4" />}
              Invite a friend
            </button>
          </div>
        </div>

        {inviteUrl && (
          <div className="mt-5 rounded-lg bg-[#0D4299]/60 border border-white/30 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-white">
            <span className="truncate font-mono">{inviteUrl}</span>
            <span className="text-[#F7FE53] font-bold shrink-0">
              Safe invite link — exposes zero private content
            </span>
          </div>
        )}
      </section>

      {/* Quick Scrapbook Counts */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
        {[
          { label: 'Opinions', value: c.opinions, to: '/opinions', bg: '#B8FFF7', icon: StickyNote },
          {
            label: 'Weekly Notes',
            value: c.weekly_thoughts,
            to: '/weekly-thought',
            bg: '#CCFDF7',
            icon: MessageSquareQuote,
          },
          { label: 'Stories', value: c.stories, to: '/stories', bg: '#FFF4A3', icon: BookOpen },
          { label: 'Pages', value: c.pages, to: '/pages', bg: '#E0F2FE', icon: Images },
          { label: 'Shared w/ Me', value: c.shared_with_me, to: '/shared', bg: '#FFE4B5', icon: Share2 },
          {
            label: 'Friends',
            value: c.friends,
            to: '/friends',
            bg: '#FFD6E0',
            icon: Users,
            badge: c.incoming_requests > 0 ? `${c.incoming_requests} req` : undefined,
          },
        ].map((tile) => {
          const Icon = tile.icon
          return (
            <Link
              key={tile.label}
              to={tile.to}
              style={{ backgroundColor: tile.bg }}
              className="rounded-xl border-2 border-[#0B2559] p-4 shadow-[4px_4px_0px_rgba(11,37,89,0.2)] hover:-translate-y-0.5 transition-transform flex flex-col justify-between min-h-[112px]"
            >
              <div className="flex items-center justify-between gap-1">
                <Icon className="w-5 h-5 text-[#0B2559]" />
                {tile.badge && (
                  <span className="rounded-full bg-[#DC2626] text-white text-[10px] font-bold px-2 py-0.5">
                    {tile.badge}
                  </span>
                )}
              </div>
              <div className="mt-3">
                <p className="font-hand text-4xl font-bold text-[#111827] leading-none">
                  {tile.value}
                </p>
                <p className="text-xs font-bold text-[#374151] mt-1">{tile.label}</p>
              </div>
            </Link>
          )
        })}
      </section>

      {/* Interactive Signature Shortcuts */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="dd-blue-panel p-6 sm:p-8 flex flex-col sm:flex-row items-center justify-between gap-6">
          <div className="space-y-3 text-center sm:text-left">
            <h2 className="font-hand text-4xl sm:text-5xl font-bold text-[#F7FE53] leading-none">
              Weekly thought
            </h2>
            <p className="text-white/95 text-sm leading-relaxed max-w-xs">
              Tap the sticky pad to jot down a thought before the week slips away.
            </p>
            <div className="flex flex-wrap gap-2 justify-center sm:justify-start">
              <Link to="/opinions/feed" className="dd-btn-yellow text-xs py-1.5 px-3">
                Opinion Wall <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
          <StickyNoteStack
            compact
            count={c.weekly_thoughts}
            label="Click to write a weekly thought :)"
            onClick={() => navigate('/weekly-thought')}
          />
        </div>

        <div className="dd-blue-panel p-6 sm:p-8 flex flex-col sm:flex-row items-center justify-between gap-6">
          <div className="space-y-3 text-center sm:text-left">
            <h2 className="font-hand text-4xl sm:text-5xl font-bold text-[#F7FE53] leading-none">
              Pages archive
            </h2>
            <p className="text-white/95 text-sm leading-relaxed max-w-xs">
              Open your stack of visual memory pages and preserve moments with photos and captions.
            </p>
            <Link to="/pages" className="dd-btn-yellow text-xs py-1.5 px-3 inline-flex">
              Open Pages <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <PaperStack
            compact
            count={c.pages}
            label="Click to open your memory pages ;)"
            onClick={() => navigate('/pages')}
          />
        </div>
      </section>

      {/* Recent Writings Grid */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Stories */}
        <div className="dd-paper-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-hand text-3xl font-bold text-[#111827]">Recent Stories</h3>
            <Link to="/stories" className="text-xs font-bold text-[#227DFF] hover:underline">
              View all →
            </Link>
          </div>
          {summary.recent_stories.length === 0 ? (
            <p className="text-sm text-[#4B5563] py-4">
              No stories yet. Start your first multi-chapter collection!
            </p>
          ) : (
            <ul className="space-y-2.5">
              {summary.recent_stories.map((s) => (
                <li key={s.id}>
                  <Link
                    to={`/stories/${s.id}/edit`}
                    className="block rounded-lg border border-[#111827]/20 bg-white hover:bg-[#FFF4A3]/40 p-3 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-bold text-sm text-[#111827] truncate">{s.title}</span>
                      <StatusBadge status={s.status} visibility={s.visibility} />
                    </div>
                    <p className="text-xs text-[#4B5563]">
                      {s.chapter_count} chapters · {formatRelativeTime(s.updated_at)}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Recent Pages */}
        <div className="dd-paper-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-hand text-3xl font-bold text-[#111827]">Recent Pages</h3>
            <Link to="/pages" className="text-xs font-bold text-[#227DFF] hover:underline">
              View all →
            </Link>
          </div>
          {summary.recent_pages.length === 0 ? (
            <p className="text-sm text-[#4B5563] py-4">
              No memory pages yet. Upload a favorite photograph!
            </p>
          ) : (
            <ul className="space-y-2.5">
              {summary.recent_pages.map((p) => (
                <li key={p.id}>
                  <Link
                    to={`/pages/${p.id}`}
                    className="block rounded-lg border border-[#111827]/20 bg-white hover:bg-[#E0F2FE] p-3 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-bold text-sm text-[#111827] truncate">{p.title}</span>
                      <StatusBadge status={p.status} visibility={p.visibility} />
                    </div>
                    <p className="text-xs text-[#4B5563]">
                      {p.image_count} photos · {formatRelativeTime(p.updated_at)}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Recent Opinions + Alerts */}
        <div className="dd-paper-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-hand text-3xl font-bold text-[#111827]">Recent Sticky Notes</h3>
            <Link to="/opinions" className="text-xs font-bold text-[#227DFF] hover:underline">
              View all →
            </Link>
          </div>
          {summary.recent_opinions.length === 0 ? (
            <p className="text-sm text-[#4B5563] py-4">
              No opinions saved yet. Click a sticky note to start.
            </p>
          ) : (
            <ul className="space-y-2">
              {summary.recent_opinions.map((o) => (
                <li key={o.id}>
                  <Link
                    to="/opinions"
                    style={{ backgroundColor: o.note_color }}
                    className="block rounded-lg border border-[#0B2559]/40 p-2.5 hover:-translate-x-0.5 transition-transform"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm text-[#111827] truncate">{o.title}</span>
                      <StatusBadge status={o.status} />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {c.unread_notifications > 0 && (
            <Link
              to="/notifications"
              className="mt-2 flex items-center justify-between rounded-lg bg-[#227DFF] text-white border-2 border-[#0B2559] px-3 py-2 text-xs font-bold"
            >
              <span className="flex items-center gap-1.5">
                <Bell className="w-4 h-4 text-[#F7FE53]" />
                {c.unread_notifications} unread notification
                {c.unread_notifications === 1 ? '' : 's'}
              </span>
              <span className="text-[#F7FE53]">Check →</span>
            </Link>
          )}
        </div>
      </section>
    </div>
  )
}
