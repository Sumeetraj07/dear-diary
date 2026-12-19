import { useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { LogOut, Menu, User, X } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { NotificationDropdown } from '../Notifications/NotificationDropdown'

export function Navbar() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [mobileOpen, setMobileOpen] = useState(false)

  const handleLogout = async () => {
    await logout()
    setMobileOpen(false)
    navigate('/')
  }

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `px-3 py-1.5 rounded-lg text-sm font-bold transition-colors whitespace-nowrap ${
      isActive
        ? 'bg-[#227DFF] text-[#F7FE53] border-2 border-[#0B2559] shadow-[2px_2px_0px_#0B2559]'
        : 'text-[#111827] hover:bg-[#227DFF]/12'
    }`

  // Exact logical sequence matching prompt: Opinions -> Opinion Wall -> Story Time -> Pages
  const authLinks = [
    { to: '/dashboard', label: 'Diary' },
    { to: '/opinions', label: 'Opinions' },
    { to: '/opinions/feed', label: 'Opinion Wall' },
    { to: '/weekly-thought', label: 'Weekly' },
    { to: '/stories', label: 'Story Time' },
    { to: '/pages', label: 'Pages' },
    { to: '/shared', label: 'Shared' },
    { to: '/friends', label: 'Friends' },
  ]

  return (
    <header className="sticky top-0 z-40 border-b-2 border-[#0B2559]/18 bg-[#F7FE53]/95 backdrop-blur-sm">
      <div className="dd-shell h-16 sm:h-[72px] flex items-center justify-between gap-3">
        <Link
          to={user ? '/dashboard' : '/'}
          className="flex items-baseline gap-2 shrink-0 group"
          onClick={() => setMobileOpen(false)}
        >
          <span className="font-hand text-3xl sm:text-4xl font-bold text-[#227DFF] leading-none group-hover:text-[#1562D8] transition-colors">
            Dear Diary
          </span>
        </Link>

        {/* Desktop nav */}
        {user ? (
          <nav className="hidden xl:flex items-center gap-1">
            {authLinks.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.to === '/opinions'} className={navLinkClass}>
                {item.label}
              </NavLink>
            ))}
          </nav>
        ) : (
          <nav className="hidden md:flex items-center gap-2">
            <NavLink to="/explore" className={navLinkClass}>
              Explore
            </NavLink>
            <NavLink to="/login" className={navLinkClass}>
              Login
            </NavLink>
            <Link to="/register" className="dd-btn-primary text-sm py-2 px-4">
              Create account
            </Link>
          </nav>
        )}

        {/* Right controls */}
        <div className="flex items-center gap-2 shrink-0">
          {user && (
            <>
              <NotificationDropdown />
              <Link
                to="/profile"
                className="hidden sm:inline-flex items-center gap-2 rounded-lg border-2 border-[#0B2559] bg-[#FFFDF4] hover:bg-[#B8FFF7] px-3 py-1.5 text-sm font-bold text-[#111827] transition-colors"
                title={`@${user.username}`}
              >
                <User className="w-4 h-4 text-[#227DFF]" />
                <span className="max-w-[120px] truncate">@{user.username}</span>
              </Link>
              <button
                type="button"
                onClick={() => void handleLogout()}
                aria-label="Log out"
                title="Log out"
                className="hidden sm:inline-flex items-center justify-center w-10 h-10 rounded-lg border-2 border-[#0B2559] bg-[#FFFDF4] hover:bg-[#FEE2E2] transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4 text-[#111827]" />
              </button>
            </>
          )}

          {/* Mobile / tablet menu toggle */}
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
            className={`${
              user ? 'xl:hidden' : 'md:hidden'
            } inline-flex items-center justify-center w-10 h-10 rounded-lg border-2 border-[#0B2559] bg-[#FFFDF4] cursor-pointer`}
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div
          className={`${
            user ? 'xl:hidden' : 'md:hidden'
          } border-t-2 border-[#0B2559] bg-[#FFFDF4] px-4 py-4 shadow-[0_8px_0px_rgba(11,37,89,0.18)]`}
        >
          {user ? (
            <div className="flex flex-col gap-1.5 max-w-md mx-auto">
              {authLinks.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/opinions'}
                  onClick={() => setMobileOpen(false)}
                  className={navLinkClass}
                >
                  {item.label}
                </NavLink>
              ))}
              <div className="border-t border-[#111827]/15 my-2 pt-2 flex items-center justify-between gap-2">
                <Link
                  to="/profile"
                  onClick={() => setMobileOpen(false)}
                  className="text-sm font-bold text-[#227DFF] flex items-center gap-1.5"
                >
                  <User className="w-4 h-4" /> @{user.username}
                </Link>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="dd-btn-secondary text-xs py-1.5 px-3"
                >
                  <LogOut className="w-3.5 h-3.5" /> Logout
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2 max-w-sm mx-auto">
              <Link
                to="/explore"
                onClick={() => setMobileOpen(false)}
                className="dd-btn-secondary w-full"
              >
                Explore the platform
              </Link>
              <Link
                to="/login"
                onClick={() => setMobileOpen(false)}
                className="dd-btn-secondary w-full"
              >
                Login
              </Link>
              <Link
                to="/register"
                onClick={() => setMobileOpen(false)}
                className="dd-btn-primary w-full"
              >
                Create an account
              </Link>
            </div>
          )}
        </div>
      )}
    </header>
  )
}
