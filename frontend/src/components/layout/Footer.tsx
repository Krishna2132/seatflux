import { Link } from 'react-router-dom';
import { BrandLogo } from '../common/BrandLogo';

export function Footer() {
  return (
    <footer className="border-t border-sf-border bg-sf-surface/60">
      <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-4 py-10 sm:flex-row sm:items-center sm:px-6 lg:px-8">
        <div>
          <BrandLogo showTagline size="sm" />
          <p className="mt-2 text-xs text-sf-muted">
            Transactional event ticketing built for real-time seat integrity.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-6 text-sm text-sf-muted">
          <Link to="/events" className="transition-colors hover:text-sf-text">
            Events
          </Link>
          <Link to="/bookings" className="transition-colors hover:text-sf-text">
            My Bookings
          </Link>
          <Link to="/login" className="transition-colors hover:text-sf-text">
            Sign in
          </Link>
          <Link to="/register" className="transition-colors hover:text-sf-text">
            Create account
          </Link>
        </div>
      </div>
    </footer>
  );
}
