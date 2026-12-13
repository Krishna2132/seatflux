import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Calendar, LogOut, Menu, Moon, Shield, Sun, Ticket, User, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { BrandLogo } from '../common/BrandLogo';
import { Button } from '../common/Button';
import { Badge } from '../common/Badge';

export function Navbar() {
  const { user, isAuthenticated, isAdmin, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);

  const handleLogout = () => {
    logout();
    setAccountOpen(false);
    setMobileOpen(false);
    navigate('/');
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `text-sm font-medium transition-colors ${
      isActive ? 'text-sf-accent' : 'text-sf-muted hover:text-sf-text'
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-sf-border bg-sf-bg/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link to="/" aria-label="SeatFlux home">
          <BrandLogo size="sm" />
        </Link>

        <nav className="hidden items-center gap-7 md:flex" aria-label="Primary navigation">
          <NavLink to="/events" className={navLinkClass}>
            Explore Events
          </NavLink>
          {isAuthenticated && (
            <NavLink to="/bookings" className={navLinkClass}>
              My Bookings
            </NavLink>
          )}
          {isAdmin && (
            <NavLink to="/admin" className={navLinkClass}>
              Admin Dashboard
            </NavLink>
          )}
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-sf-border bg-sf-surface text-sf-muted transition-colors hover:border-sf-accent/50 hover:text-sf-text"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          {isAuthenticated && user ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => setAccountOpen((prev) => !prev)}
                aria-expanded={accountOpen}
                aria-label="Account menu"
                className="flex items-center gap-2 rounded-lg border border-sf-border bg-sf-surface px-3 py-1.5 text-sm font-medium text-sf-text transition-colors hover:border-sf-accent/50"
              >
                <User className="h-4 w-4 text-sf-accent" />
                <span className="max-w-[130px] truncate">{user.name}</span>
                {isAdmin && <Badge variant="accent">ADMIN</Badge>}
              </button>

              {accountOpen && (
                <div className="absolute right-0 mt-2 w-60 rounded-xl border border-sf-border bg-sf-surface p-2 shadow-xl">
                  <div className="border-b border-sf-border px-3 py-2">
                    <p className="truncate text-sm font-semibold text-sf-text">{user.name}</p>
                    <p className="truncate text-xs text-sf-muted">{user.email}</p>
                  </div>
                  <div className="mt-1 space-y-1">
                    <Link
                      to="/bookings"
                      onClick={() => setAccountOpen(false)}
                      className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-sf-text hover:bg-sf-elevated"
                    >
                      <Ticket className="h-4 w-4 text-sf-accent" />
                      My Bookings
                    </Link>
                    {isAdmin && (
                      <Link
                        to="/admin"
                        onClick={() => setAccountOpen(false)}
                        className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-sf-text hover:bg-sf-elevated"
                      >
                        <Shield className="h-4 w-4 text-sf-accent" />
                        Admin Dashboard
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-sf-error hover:bg-sf-error/10"
                    >
                      <LogOut className="h-4 w-4" />
                      Logout
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link to="/login">
                <Button variant="ghost" size="sm">
                  Sign in
                </Button>
              </Link>
              <Link to="/register">
                <Button size="sm">Get started</Button>
              </Link>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 md:hidden">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-sf-border bg-sf-surface text-sf-muted"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            aria-expanded={mobileOpen}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-sf-border bg-sf-surface text-sf-text"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-sf-border bg-sf-surface px-4 py-4 md:hidden">
          <div className="flex flex-col gap-3">
            <Link
              to="/events"
              onClick={() => setMobileOpen(false)}
              className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-sf-text hover:bg-sf-elevated"
            >
              <Calendar className="h-4 w-4 text-sf-accent" />
              Explore Events
            </Link>
            {isAuthenticated ? (
              <>
                <Link
                  to="/bookings"
                  onClick={() => setMobileOpen(false)}
                  className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-sf-text hover:bg-sf-elevated"
                >
                  <Ticket className="h-4 w-4 text-sf-accent" />
                  My Bookings
                </Link>
                {isAdmin && (
                  <Link
                    to="/admin"
                    onClick={() => setMobileOpen(false)}
                    className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-sf-text hover:bg-sf-elevated"
                  >
                    <Shield className="h-4 w-4 text-sf-accent" />
                    Admin Dashboard
                  </Link>
                )}
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-sf-error hover:bg-sf-error/10"
                >
                  <LogOut className="h-4 w-4" />
                  Logout ({user?.name})
                </button>
              </>
            ) : (
              <div className="grid grid-cols-2 gap-2 pt-2">
                <Link to="/login" onClick={() => setMobileOpen(false)}>
                  <Button variant="secondary" className="w-full" size="sm">
                    Sign in
                  </Button>
                </Link>
                <Link to="/register" onClick={() => setMobileOpen(false)}>
                  <Button className="w-full" size="sm">
                    Get started
                  </Button>
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
