import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Bell,
  BookOpen,
  EyeOff,
  Images,
  Layers,
  Lock,
  Share2,
  StickyNote,
  Users,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'

export function ExplorePage() {
  const { user } = useAuth()

  const features = [
    {
      icon: StickyNote,
      title: 'Opinions & Weekly Thought',
      quote: 'Non tutte le verità piacciono a tutti.',
      color: '#B8FFF7',
      points: [
        'Write unlimited digital sticky notes with custom pastel paper colours.',
        'Every note saves as a private draft until you explicitly publish it.',
        'On the Opinion Wall, accepted friends see your @username while non-friends strictly see "Anonymous" (enforced at API level).',
      ],
    },
    {
      icon: BookOpen,
      title: 'Story Time Collections',
      quote: 'Ogni storia merita di essere raccontata.',
      color: '#FFF4A3',
      points: [
        'Group unlimited chapters inside a single parent Story Time collection.',
        'Reorder, edit, and save chapters anytime without ever auto-publishing.',
        'Publish named collections with an optional cover photo and description, or share privately with one @username.',
      ],
    },
    {
      icon: Images,
      title: 'Pages Visual Archive',
      quote: 'Ogni immagine racconta una storia.',
      color: '#E0F2FE',
      points: [
        'Upload real photographs from your device into private cloud/disk storage — never stored as base64 in the database.',
        'Add individual photo captions, reorder images, tag memories, and set the date of each moment.',
        'Short-lived signed media URLs re-check live permissions on every request.',
      ],
    },
    {
      icon: Users,
      title: 'Usernames, Sharing & Alerts',
      quote: 'Prima che diventi un ricordo.',
      color: '#FFD6E0',
      points: [
        'Every member chooses a unique, case-insensitive @username protected at the database level.',
        'Direct private sharing works by @username without needing email addresses — and you can revoke access instantly.',
        'Receive real-time in-app notifications for friend requests, accepted invites, shared stories, and shared pages.',
      ],
    },
  ]

  return (
    <div className="dd-shell py-10 sm:py-14 max-w-6xl mx-auto animate-dd-fade">
      <div className="text-center mb-12">
        <div className="dd-blue-pill mb-4">
          <h1 className="font-hand text-5xl sm:text-6xl font-bold leading-none px-2">
            Explore Dear Diary
          </h1>
        </div>
        <p className="text-base sm:text-lg text-[#1F2937] max-w-2xl mx-auto leading-relaxed font-medium">
          A calm, creative home for personal writing, honest opinions, multi-chapter stories, and
          visual memory scrapbooks. No algorithmic clutter — just your corner of the internet.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-12">
        {features.map((feat) => {
          const Icon = feat.icon
          return (
            <article
              key={feat.title}
              style={{ backgroundColor: feat.color }}
              className="rounded-xl border-2 border-[#0B2559] p-6 sm:p-7 shadow-[6px_6px_0px_rgba(11,37,89,0.22)] flex flex-col gap-3"
            >
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-lg bg-[#227DFF] border-2 border-[#0B2559] flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5 text-[#F7FE53]" />
                </div>
                <div>
                  <h2 className="font-hand text-3xl sm:text-4xl font-bold text-[#111827] leading-none">
                    {feat.title}
                  </h2>
                  <p className="font-note text-sm text-[#9A2B00] mt-0.5">{feat.quote}</p>
                </div>
              </div>
              <ul className="space-y-2 mt-2 text-sm text-[#1F2937] leading-relaxed">
                {feat.points.map((pt) => (
                  <li key={pt} className="flex items-start gap-2">
                    <span className="w-2 h-2 rounded-full bg-[#227DFF] mt-1.5 shrink-0" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </article>
          )
        })}
      </div>

      <div className="dd-blue-panel p-7 sm:p-10">
        <h2 className="font-hand text-4xl sm:text-5xl font-bold text-[#F7FE53] text-center mb-6">
          How privacy works here
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
          {[
            { icon: Lock, label: 'Private by default', text: 'Drafts never appear anywhere public.' },
            {
              icon: EyeOff,
              label: 'True anonymity',
              text: 'Backend strips identity fields for non-friends.',
            },
            {
              icon: Layers,
              label: 'Parent collections',
              text: 'Chapters stay bound to their parent story.',
            },
            {
              icon: Bell,
              label: 'Live alerts',
              text: 'Instant notifications when someone shares with you.',
            },
          ].map((b) => {
            const Icon = b.icon
            return (
              <div
                key={b.label}
                className="rounded-lg bg-[#0D4299]/55 border border-white/30 p-4 text-white"
              >
                <Icon className="w-5 h-5 text-[#F7FE53] mb-2" />
                <p className="font-bold">{b.label}</p>
                <p className="text-white/90 text-xs mt-1 leading-relaxed">{b.text}</p>
              </div>
            )
          })}
        </div>

        <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
          {user ? (
            <Link to="/dashboard" className="dd-btn-yellow">
              Open your diary <ArrowRight className="w-4 h-4" />
            </Link>
          ) : (
            <>
              <Link to="/register" className="dd-btn-yellow">
                Create an account <ArrowRight className="w-4 h-4" />
              </Link>
              <Link to="/login" className="dd-btn-secondary">
                <Share2 className="w-4 h-4" /> Already have an account? Login
              </Link>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
