import { Link } from 'react-router-dom'
import { ArrowLeft, ShieldCheck } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'

const SECTIONS = [
  {
    title: '1. Information We Collect',
    body: 'When you create a Dear Diary account, we collect your email address, chosen unique username, display name, and hashed password. We also store the content you voluntarily create inside the app: opinions, weekly thoughts, stories, chapters, memory pages, uploaded photographs, attached song metadata, friend connections, sharing records, and safety reports.',
  },
  {
    title: '2. Private by Default & Anonymous Opinions',
    body: 'All drafts, stories, memory pages, and uploaded photos are private by default and accessible only to you unless you explicitly publish or share them with selected usernames. On the Opinion Wall, your username is shown only to yourself and accepted friends — everyone else sees "Anonymous", enforced at the server API level.',
  },
  {
    title: '3. Photographs & Media Storage',
    body: 'Photos you attach to sticky notes, stories, or memory pages are stored securely in our Cloudflare D1 database as raw binary chunks and served through short-lived signed URLs that re-check your access permissions on every request. Your device photos are never accessed unless you select them.',
  },
  {
    title: '4. Third-Party Services',
    body: 'Dear Diary uses Cloudflare Workers and D1 to host the app and store data. Optional song search uses the YouTube Data API v3 (and embedded YouTube IFrame Player) or Apple iTunes Search API when you choose to attach music. We do not sell your personal information or run third-party ad trackers.',
  },
  {
    title: '5. Safety, Reporting & Blocking',
    body: 'You can report inappropriate public opinions or weekly thoughts directly inside the app. You can also block any user (including anonymous authors on the Opinion Wall without revealing their identity). Blocked users are hidden from your feed, and friendships, pending requests, and active shares between you are removed.',
  },
  {
    title: '6. Account & Data Deletion',
    body: 'You can permanently delete your account and all associated content (opinions, thoughts, stories, chapters, memory pages, uploaded photos, friendships, shares, and notifications) at any time from your Profile page under "Delete Account". Deletion requires your current password and cannot be undone.',
  },
  {
    title: '7. Security & Children’s Privacy',
    body: 'Passwords are stored only as cryptographic hashes, never in plain text. Dear Diary is not intended for children under 13. If you have privacy questions or requests, please reach out to the app administrator.',
  },
]

export function PrivacyPolicyPage() {
  const { user } = useAuth()

  return (
    <div className="dd-shell py-6 sm:py-12 max-w-3xl mx-auto space-y-6 animate-dd-fade">
      <div className="text-center">
        <div className="dd-blue-pill mb-3">
          <h1 className="font-hand text-4xl sm:text-6xl font-bold leading-none px-2">
            Privacy Policy
          </h1>
        </div>
        <p className="text-xs sm:text-sm font-bold text-[#1562D8] flex items-center justify-center gap-1.5">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          Effective December 25, 2026 · Dear Diary
        </p>
      </div>

      <article className="dd-paper-card p-5 sm:p-8 space-y-5">
        <p className="text-sm sm:text-base text-[#1F2937] leading-relaxed">
          Dear Diary (<em>“Prima che diventi un ricordo.”</em>) is built around privacy and personal
          ownership. This Privacy Policy explains clearly what data we collect, how it is protected,
          and how you control or delete it across both web and mobile versions of the app.
        </p>

        <div className="divide-y divide-[#0B2559]/15">
          {SECTIONS.map((sec) => (
            <section key={sec.title} className="py-4 first:pt-2 last:pb-1 space-y-1.5">
              <h2 className="font-hand text-2xl sm:text-3xl font-bold text-[#0B2559] leading-tight">
                {sec.title}
              </h2>
              <p className="text-sm text-[#374151] leading-relaxed">{sec.body}</p>
            </section>
          ))}
        </div>

        <div className="pt-4 border-t border-[#0B2559]/15 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <Link to={user ? '/profile' : '/'} className="dd-btn-secondary text-sm">
            <ArrowLeft className="w-4 h-4" />
            {user ? 'Back to Profile' : 'Back to Home'}
          </Link>
          {user && (
            <Link to="/profile#delete-account" className="text-xs font-bold text-[#991B1B] hover:underline text-center sm:text-right">
              Manage or delete your account →
            </Link>
          )}
        </div>
      </article>
    </div>
  )
}
