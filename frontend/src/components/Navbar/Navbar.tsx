import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { Check, ChevronDown, LogOut, Menu, User, UserPlus, X } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { NotificationDropdown } from '../Notifications/NotificationDropdown'

export function Navbar() {
  const { user, savedAccounts, logout, switchAccount, forgetAccount } = useAuth()
  const navigate = useNavigate()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [accountMenuOpen, setAccountMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!accountMenuOpen) return
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [accountMenuOpen])

  const handleLogout = async () => {
    await logout()
    setAccountMenuOpen(false)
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

  const otherAccounts = savedAccounts.filter((a) => a.id !== user?.id)

  const renderUserIcon = (avatarUrl: string | null | undefined, username: string, sizeClass = 'w-5 h-5') =>
    avatarUrl ? (
      <img
        src={avatarUrl}
        alt={`@${username}`}
        className={`${sizeClass} rounded-full object-cover border border-[#0B2559]/50 shrink-0`}
      />
    ) : (
      <User className="w-4 h-4 text-[#227DFF] shrink-0" />
    )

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
              <div className="relative hidden sm:block" ref={menuRef}>
                <button
                  type="button"
                  onClick={() => setAccountMenuOpen((v) => !v)}
                  className="inline-flex items-center gap-2 rounded-lg border-2 border-[#0B2559] bg-[#FFFDF4] hover:bg-[#B8FFF7] px-3 py-1.5 text-sm font-bold text-[#111827] transition-colors cursor-pointer"
                  title={`@${user.username}`}
                  aria-expanded={accountMenuOpen}
                  aria-label="Account menu"
                >
                  {renderUserIcon(user.avatar_url, user.username, 'w-5 h-5')}
                  <span className="max-w-[120px] truncate">@{user.username}</span>
                  <ChevronDown className="w-3.5 h-3.5 text-[#374151]" />
                </button>

                {accountMenuOpen && (
                  <div className="absolute right-0 mt-2 w-64 rounded-xl border-2 border-[#0B2559] bg-[#FFFDF4] shadow-[6px_6px_0px_rgba(11,37,89,0.22)] p-2 z-50 space-y-1">
                    <Link
                      to="/profile"
                      onClick={() => setAccountMenuOpen(false)}
                      className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 bg-[#E0F2FE] border border-[#0B2559]/25 hover:bg-[#B8FFF7] transition-colors"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {renderUserIcon(user.avatar_url, user.username, 'w-7 h-7')}
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#111827] truncate">@{user.username}</p>
                          <p className="text-[10px] text-[#374151] truncate">{user.display_name} · Profile</p>
                        </div>
                      </div>
                      <Check className="w-4 h-4 text-[#047857] shrink-0" />
                    </Link>

                    {otherAccounts.length > 0 && (
                      <div className="pt-1 border-t border-[#0B2559]/15 space-y-1">
                        <p className="px-2 text-[10px] font-bold uppercase tracking-wide text-[#4B5563]">
                          Switch account
                        </p>
                        {otherAccounts.map((acc) => (
                          <div
                            key={acc.id}
                            className="flex items-center gap-1 rounded-lg hover:bg-[#FAF98A]/60 pr-1"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setAccountMenuOpen(false)
                                switchAccount(acc.id)
                              }}
                              className="flex-1 flex items-center gap-2 px-2 py-1.5 text-left min-w-0 cursor-pointer"
                            >
                              {renderUserIcon(acc.avatar_url, acc.username, 'w-6 h-6')}
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-[#111827] truncate">@{acc.username}</p>
                                <p className="text-[10px] text-[#4B5563] truncate">{acc.display_name}</p>
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => forgetAccount(acc.id)}
                              title={`Remove @${acc.username} from device`}
                              aria-label={`Remove @${acc.username}`}
                              className="p-1 text-[#6B7280] hover:text-[#991B1B] cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="pt-1 border-t border-[#0B2559]/15 space-y-1">
                      <Link
                        to="/login?addAccount=1"
                        onClick={() => setAccountMenuOpen(false)}
                        className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-bold text-[#1562D8] hover:bg-[#E0F2FE] transition-colors"
                      >
                        <UserPlus className="w-4 h-4 shrink-0" /> Add another account
                      </Link>
                      <button
                        type="button"
                        onClick={() => void handleLogout()}
                        className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-bold text-[#991B1B] hover:bg-[#FEE2E2] transition-colors cursor-pointer"
                      >
                        <LogOut className="w-4 h-4 shrink-0" /> Log out @{user.username}
                      </button>
                    </div>
                  </div>
                )}
              </div>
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
          } border-t-2 border-[#0B2559] bg-[#FFFDF4] px-4 py-4 shadow-[0_8px_0px_rgba(11,37,89,0.18)] max-h-[82dvh] overflow-y-auto`}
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

              <div className="border-t border-[#111827]/15 my-2 pt-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Link
                    to="/profile"
                    onClick={() => setMobileOpen(false)}
                    className="text-sm font-bold text-[#227DFF] flex items-center gap-2 min-w-0"
                  >
                    {renderUserIcon(user.avatar_url, user.username, 'w-6 h-6')}
                    <span className="truncate">@{user.username}</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => void handleLogout()}
                    className="dd-btn-secondary text-xs py-1.5 px-3 shrink-0"
                  >
                    <LogOut className="w-3.5 h-3.5" /> Logout
                  </button>
                </div>

                {otherAccounts.length > 0 && (
                  <div className="space-y-1 pt-1">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-[#4B5563]">
                      Switch account
                    </p>
                    {otherAccounts.map((acc) => (
                      <div key={acc.id} className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setMobileOpen(false)
                            switchAccount(acc.id)
                          }}
                          className="flex-1 flex items-center gap-2 rounded-lg border border-[#0B2559]/25 bg-white px-2.5 py-2 text-left min-w-0 cursor-pointer"
                        >
                          {renderUserIcon(acc.avatar_url, acc.username, 'w-6 h-6')}
                          <span className="text-xs font-bold text-[#111827] truncate">
                            @{acc.username}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => forgetAccount(acc.id)}
                          aria-label={`Remove @${acc.username}`}
                          className="p-2 rounded-lg border border-[#0B2559]/20 text-[#6B7280] hover:text-[#991B1B] cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <Link
                  to="/login?addAccount=1"
                  onClick={() => setMobileOpen(false)}
                  className="dd-btn-secondary w-full text-xs py-2 justify-center text-[#1562D8]"
                >
                  <UserPlus className="w-3.5 h-3.5" /> Add another account
                </Link>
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
