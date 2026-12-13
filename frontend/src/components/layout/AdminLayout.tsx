import { ReactNode, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarPlus,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Moon,
  Sun,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { BrandLogo } from '../common/BrandLogo';

export function AdminLayout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
      isActive
        ? 'bg-sf-accent/15 text-sf-accent'
        : 'text-sf-muted hover:bg-sf-elevated hover:text-sf-text'
    }`;

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const navContent = (
    <div className="flex h-full flex-col justify-between p-4">
      <div>
        <div className="px-2 py-2">
          <Link to="/" className="inline-block">
            <BrandLogo size="sm" />
          </Link>
          <p className="mt-2 text-xs font-medium uppercase tracking-wider text-sf-muted">
            Admin Console
          </p>
        </div>

        <nav className="mt-6 space-y-1.5" aria-label="Admin navigation">
          <NavLink to="/admin" end className={linkClass} onClick={() => setSidebarOpen(false)}>
            <LayoutDashboard className="h-4 w-4" />
            Overview
          </NavLink>
          <NavLink to="/admin/events" className={linkClass} onClick={() => setSidebarOpen(false)}>
            <ListChecks className="h-4 w-4" />
            Manage Events
          </NavLink>
          <NavLink
            to="/admin/events/new"
            className={linkClass}
            onClick={() => setSidebarOpen(false)}
          >
            <CalendarPlus className="h-4 w-4" />
            Create Event
          </NavLink>
        </nav>
      </div>

      <div className="space-y-2 border-t border-sf-border pt-4">
        <div className="px-3 py-1">
          <p className="truncate text-sm font-semibold text-sf-text">{user?.name}</p>
          <p className="truncate text-xs text-sf-muted">{user?.email}</p>
        </div>
        <Link
          to="/events"
          className="flex items-center gap-3 rounded-xl px-3.5 py-2 text-sm text-sf-muted hover:bg-sf-elevated hover:text-sf-text"
        >
          <ArrowLeft className="h-4 w-4" />
          Public Catalog
        </Link>
        <button
          type="button"
          onClick={toggleTheme}
          className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2 text-left text-sm text-sf-muted hover:bg-sf-elevated hover:text-sf-text"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          {theme === 'dark' ? 'Light theme' : 'Dark theme'}
        </button>
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2 text-left text-sm text-sf-error hover:bg-sf-error/10"
        >
          <LogOut className="h-4 w-4" />
          Logout
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-sf-bg text-sf-text">
      <aside className="hidden w-64 shrink-0 border-r border-sf-border bg-sf-surface lg:block">
        {navContent}
      </aside>

      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-64 border-r border-sf-border bg-sf-surface">{navContent}</div>
          <div
            className="flex-1 bg-slate-950/60"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b border-sf-border bg-sf-surface px-4 lg:hidden">
          <BrandLogo size="sm" />
          <button
            type="button"
            onClick={() => setSidebarOpen((prev) => !prev)}
            aria-label="Toggle admin sidebar"
            className="rounded-lg border border-sf-border p-2 text-sf-text"
          >
            {sidebarOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </header>
        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
