import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, BookOpen, EyeOff, Lock, Share2, ShieldCheck, Users } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { CurvedArrowLeft, CurvedArrowRight } from '../../components/Decorative/CurvedArrows'
import { StickyNoteStack } from '../../components/StickyNotes/StickyNoteStack'
import { PaperStack } from '../../components/PaperStack/PaperStack'

export function LandingPage() {
  const { user } = useAuth()
  const navigate = useNavigate()

  const goOrAuth = (authedPath: string) => {
    navigate(user ? authedPath : '/register')
  }

  return (
    <div className="pb-12">
      {/* SECTION 1: DEAR DIARY HERO (faithful to Frame 1) */}
      <section className="dd-shell pt-10 sm:pt-14 lg:pt-20 pb-16 sm:pb-24">
        <div className="relative max-w-5xl mx-auto">
          {/* Decorative curved arrows framing header & blue container on large screens */}
          <CurvedArrowLeft className="hidden lg:block absolute -left-8 xl:-left-16 top-8 w-36 xl:w-44 h-64 pointer-events-none opacity-85" />
          <CurvedArrowRight className="hidden lg:block absolute -right-8 xl:-right-16 top-32 w-36 xl:w-44 h-56 pointer-events-none opacity-85" />

          <div className="text-center animate-dd-fade">
            <div className="dd-blue-pill mb-5">
              <h1 className="font-hand text-5xl sm:text-6xl lg:text-7xl font-bold leading-none px-2">
                Dear Diary
              </h1>
            </div>

            <p className="font-hand text-3xl sm:text-4xl lg:text-[2.75rem] font-bold text-[#9A2B00] leading-tight">
              Prima che diventi un ricordo.
            </p>
            <p className="font-note text-lg sm:text-xl text-[#7C2D12] mt-1">
              (Before it becomes a memory — Tra le pagine, il tempo si ferma.)
            </p>
          </div>

          {/* Primary Blue Editorial Container */}
          <div className="dd-blue-panel mt-8 sm:mt-10 max-w-3xl mx-auto p-7 sm:p-10 lg:p-12 text-center animate-dd-fade">
            <h2 className="font-hand text-3xl sm:text-4xl lg:text-[2.85rem] font-bold text-[#F7FE53] leading-tight mb-5">
              A Place for Everything on Your Mind.
            </h2>
            <p className="text-white text-base sm:text-lg leading-relaxed max-w-2xl mx-auto font-medium">
              Life moves fast. Days turn into months, and moments that once meant everything slowly
              become memories. This is a space to write them down, preserve them and revisit them
              whenever you want.
            </p>
            <p className="font-note text-[#F7FE53] text-lg sm:text-xl mt-4">
              Your thoughts. Your days. Your story. No expectations — just expression.
            </p>

            {/* Primary CTAs */}
            <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3.5">
              {user ? (
                <>
                  <Link to="/dashboard" className="dd-btn-yellow text-base w-full sm:w-auto">
                    Open my diary <ArrowRight className="w-4 h-4" />
                  </Link>
                  <Link to="/explore" className="dd-btn-secondary text-base w-full sm:w-auto">
                    Explore the platform
                  </Link>
                </>
              ) : (
                <>
                  <Link to="/register" className="dd-btn-yellow text-base w-full sm:w-auto">
                    Create an account <ArrowRight className="w-4 h-4" />
                  </Link>
                  <Link to="/login" className="dd-btn-secondary text-base w-full sm:w-auto">
                    Login
                  </Link>
                  <Link
                    to="/explore"
                    className="inline-flex items-center justify-center gap-1.5 text-sm font-bold text-white underline underline-offset-4 hover:text-[#F7FE53] px-3 py-2"
                  >
                    Explore the platform
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 2: OPINIONS & WEEKLY THOUGHT (faithful to Frame 2) */}
      <section className="dd-shell py-14 sm:py-20">
        <div className="relative max-w-6xl mx-auto">
          <CurvedArrowLeft className="hidden lg:block absolute -left-4 xl:-left-12 top-6 w-32 xl:w-40 h-56 pointer-events-none opacity-85" />
          <CurvedArrowRight className="hidden lg:block absolute -right-4 xl:-right-12 top-24 w-32 xl:w-40 h-52 pointer-events-none opacity-85" />

          <div className="text-center mb-8 sm:mb-10">
            <div className="dd-blue-pill mb-4">
              <h2 className="font-hand text-5xl sm:text-6xl font-bold leading-none px-3">
                Opinions
              </h2>
            </div>
            <p className="font-hand text-3xl sm:text-4xl font-bold text-[#9A2B00] leading-tight">
              Non tutte le verità piacciono a tutti.
            </p>
            <p className="font-note text-lg sm:text-xl text-[#7C2D12] mt-1">
              (Not every truth pleases everyone — Write what you think, not what people expect.)
            </p>
          </div>

          <div className="dd-blue-panel max-w-5xl mx-auto p-6 sm:p-10 lg:p-12">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-center">
              <div className="lg:col-span-6 space-y-4">
                <h3 className="font-hand text-5xl sm:text-6xl font-bold text-[#F7FE53] leading-none">
                  Weekly thought
                </h3>
                <p className="text-white text-base sm:text-lg leading-relaxed font-medium">
                  Click on the sticky pads to write down your thoughts, because thoughts are meant
                  to be said out loud. Keep them strictly private as personal drafts, or publish
                  them to the Opinion Wall whenever you feel ready.
                </p>
                <div className="rounded-lg bg-[#0D4299]/55 border border-white/30 p-4 text-sm text-white/95 leading-relaxed flex items-start gap-3">
                  <EyeOff className="w-5 h-5 text-[#F7FE53] shrink-0 mt-0.5" />
                  <p>
                    On the Opinion Wall, <strong>accepted friends</strong> see your username —
                    everyone else sees <strong>Anonymous</strong>, enforced strictly on the backend
                    API.
                  </p>
                </div>
                <div className="pt-2 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => goOrAuth('/opinions')}
                    className="dd-btn-yellow text-sm"
                  >
                    Open Opinions Studio
                  </button>
                  <button
                    type="button"
                    onClick={() => goOrAuth('/opinions/feed')}
                    className="dd-btn-secondary text-sm"
                  >
                    Visit Opinion Wall
                  </button>
                </div>
              </div>

              <div className="lg:col-span-6 flex items-center justify-center lg:justify-end pt-4 lg:pt-0">
                <StickyNoteStack
                  label="Click on this to write your thoughts :)"
                  onClick={() => goOrAuth('/weekly-thought')}
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 3: STORY TIME & PAGES (faithful to Frame 3) */}
      <section className="dd-shell py-14 sm:py-20">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-8 sm:mb-10">
            <div className="dd-blue-pill mb-4">
              <h2 className="font-hand text-5xl sm:text-6xl font-bold leading-none px-3">
                Story Time
              </h2>
            </div>
            <p className="font-hand text-3xl sm:text-4xl font-bold text-[#9A2B00] leading-tight">
              Ogni storia merita di essere raccontata.
            </p>
            <p className="font-note text-lg sm:text-xl text-[#7C2D12] mt-1 max-w-2xl mx-auto">
              (The unexpected encounters, the unbelievable coincidences, the beautiful chaos and
              the stories that are too good to keep to yourself.)
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center max-w-5xl mx-auto">
            {/* Pages Blue Container */}
            <div className="lg:col-span-7 dd-blue-panel p-7 sm:p-10 space-y-4">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <h3 className="font-hand text-5xl sm:text-6xl font-bold text-[#F7FE53] leading-none">
                  Pages
                </h3>
                <span className="font-note text-sm text-[#F7FE53] bg-[#0D4299]/55 px-3 py-1 rounded-full border border-white/30">
                  Ogni immagine racconta una storia.
                </span>
              </div>
              <p className="text-white text-base sm:text-lg leading-relaxed font-medium">
                Some memories are better expressed through words, others through photographs. A
                random picture from a college day, a sunset from a memorable trip, a familiar face,
                or a moment you wish could last a little longer.
              </p>
              <p className="text-white/95 text-sm sm:text-base leading-relaxed">
                Create long-form chaptered stories in <strong>Story Time</strong>, or craft visual
                scrapbooks in <strong>Pages</strong> with multiple real photographs, captions, dates
                and tags. Everything stays private until you explicitly publish or share it.
              </p>
              <div className="pt-2 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => goOrAuth('/stories')}
                  className="dd-btn-yellow text-sm"
                >
                  <BookOpen className="w-4 h-4" /> Start a Story
                </button>
                <button
                  type="button"
                  onClick={() => goOrAuth('/pages')}
                  className="dd-btn-secondary text-sm"
                >
                  Open Pages Archive
                </button>
              </div>
            </div>

            {/* Interactive Blue Stacked Paper */}
            <div className="lg:col-span-5 flex items-center justify-center pt-4 lg:pt-0">
              <PaperStack
                label="Click to add new pages to write your story ;)"
                onClick={() => goOrAuth('/pages')}
              />
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 4: PRIVATE BY DEFAULT & SHARED BY CHOICE */}
      <section className="dd-shell pt-10 pb-8">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-8">
            <h2 className="font-hand text-4xl sm:text-5xl font-bold text-[#111827]">
              Private by default. Shared with the right people.
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {[
              {
                icon: Lock,
                title: 'Owner-Only Drafts',
                text: 'Every sticky note, story chapter, and photo page begins strictly private. Saving never auto-publishes.',
                bg: '#FFFDF4',
              },
              {
                icon: Share2,
                title: 'Share by @username',
                text: 'Send a private story or memory page straight to a friend using their unique username — no email needed.',
                bg: '#B8FFF7',
              },
              {
                icon: ShieldCheck,
                title: 'Revocable & Secure',
                text: 'Revoke access anytime and recipients immediately lose access to both the text and protected photographs.',
                bg: '#FFF4A3',
              },
            ].map((card) => {
              const Icon = card.icon
              return (
                <div
                  key={card.title}
                  style={{ backgroundColor: card.bg }}
                  className="rounded-xl border-2 border-[#0B2559] p-6 shadow-[5px_5px_0px_rgba(11,37,89,0.2)]"
                >
                  <div className="w-11 h-11 rounded-lg bg-[#227DFF] border-2 border-[#0B2559] flex items-center justify-center mb-4">
                    <Icon className="w-5 h-5 text-[#F7FE53]" />
                  </div>
                  <h3 className="font-hand text-3xl font-bold text-[#111827] mb-1.5">
                    {card.title}
                  </h3>
                  <p className="text-sm text-[#1F2937] leading-relaxed">{card.text}</p>
                </div>
              )
            })}
          </div>

          <div className="mt-10 text-center">
            <div className="dd-paper-card inline-flex flex-col sm:flex-row items-center gap-4 px-7 py-5">
              <div className="flex items-center gap-2 text-left">
                <Users className="w-6 h-6 text-[#227DFF] shrink-0" />
                <p className="text-sm font-semibold text-[#111827]">
                  Ready to claim your unique <span className="text-[#227DFF]">@username</span>?
                </p>
              </div>
              <Link to={user ? '/dashboard' : '/register'} className="dd-btn-primary text-sm">
                {user ? 'Go to your diary' : 'Create your free account'}
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
