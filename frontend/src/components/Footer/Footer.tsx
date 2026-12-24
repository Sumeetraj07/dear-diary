import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'

export function Footer() {
  const { user } = useAuth()
  return (
    <footer className="mt-20 border-t-2 border-[#0B2559]/20 bg-[#FAF98A]/60 py-10">
      <div className="dd-shell flex flex-col md:flex-row items-center justify-between gap-6">
        <div className="text-center md:text-left">
          <p className="font-hand text-3xl font-bold text-[#227DFF] leading-none">Dear Diary</p>
          <p className="font-hand text-xl text-[#9A2B00] mt-1">
            Prima che diventi un ricordo.
          </p>
        </div>

        <nav className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm font-semibold text-[#111827]">
          <Link to="/" className="hover:text-[#227DFF] transition-colors">
            Home
          </Link>
          <Link to="/explore" className="hover:text-[#227DFF] transition-colors">
            Explore
          </Link>
          <Link to="/privacy" className="hover:text-[#227DFF] transition-colors">
            Privacy Policy
          </Link>
          {user ? (
            <>
              <Link to="/opinions" className="hover:text-[#227DFF] transition-colors">
                Opinions
              </Link>
              <Link to="/opinions/feed" className="hover:text-[#227DFF] transition-colors">
                Opinion Wall
              </Link>
              <Link to="/stories" className="hover:text-[#227DFF] transition-colors">
                Story Time
              </Link>
              <Link to="/pages" className="hover:text-[#227DFF] transition-colors">
                Pages
              </Link>
            </>
          ) : (
            <>
              <Link to="/login" className="hover:text-[#227DFF] transition-colors">
                Login
              </Link>
              <Link to="/register" className="hover:text-[#227DFF] transition-colors">
                Create account
              </Link>
            </>
          )}
        </nav>

        <p className="text-xs font-medium text-[#374151]">
          Private by default · Shared by choice
        </p>
      </div>
    </footer>
  )
}
