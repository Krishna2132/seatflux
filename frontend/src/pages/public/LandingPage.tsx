import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  CalendarCheck,
  Compass,
  Lock,
  Music,
  Cpu,
  Trophy,
  Smile,
  Wrench,
  Briefcase,
  Sparkles,
  Palette,
  Search,
  Ticket,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { listUpcomingEvents } from '../../api/events.api';
import type { EventItem } from '../../types/event.types';
import { EventCard } from '../../components/events/EventCard';
import { Button } from '../../components/common/Button';
import { EventCardSkeleton } from '../../components/common/States';

const CATEGORIES = [
  { name: 'Music and Concerts', icon: Music, query: 'Music' },
  { name: 'Technology', icon: Cpu, query: 'Technology' },
  { name: 'Sports', icon: Trophy, query: 'Sports' },
  { name: 'Comedy', icon: Smile, query: 'Comedy' },
  { name: 'Workshops', icon: Wrench, query: 'Workshops' },
  { name: 'Business', icon: Briefcase, query: 'Business' },
  { name: 'Festivals', icon: Sparkles, query: 'Festivals' },
  { name: 'Arts and Culture', icon: Palette, query: 'Arts' },
];

const HOW_IT_WORKS = [
  {
    step: '01',
    title: 'Discover live experiences',
    description:
      'Filter upcoming events by category, venue, date range, and ticket price with real-time seat availability.',
    icon: Compass,
  },
  {
    step: '02',
    title: 'Reserve with atomic locking',
    description:
      'Every booking is processed inside a PostgreSQL transaction with row-level locking so seats are never oversold.',
    icon: Lock,
  },
  {
    step: '03',
    title: 'Manage in your ticket wallet',
    description:
      'Access your confirmed bookings, review price snapshots, and cancel eligible tickets before the event starts.',
    icon: CalendarCheck,
  },
];

export function LandingPage() {
  const { isAuthenticated, token } = useAuth();
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!token) {
      setEvents([]);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    listUpcomingEvents(token, controller.signal)
      .then((res) => {
        setEvents(res.events.slice(0, 3));
      })
      .catch(() => {
        // Non-blocking on landing page
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [token]);

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    if (trimmed) {
      navigate(`/events?name=${encodeURIComponent(trimmed)}`);
    } else {
      navigate('/events');
    }
  };

  return (
    <div className="space-y-20 pb-20">
      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-sf-border bg-sf-surface/40">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_rgba(20,184,166,0.14),_transparent_55%)]"
        />
        <div className="relative mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="max-w-3xl"
          >
            <span className="inline-flex items-center gap-2 rounded-full border border-sf-accent/30 bg-sf-accent/10 px-3.5 py-1 text-xs font-semibold uppercase tracking-wider text-sf-accent-soft">
              <Ticket className="h-3.5 w-3.5" />
              Every Seat. Every Experience.
            </span>

            <h1 className="mt-6 font-display text-4xl font-bold tracking-tight text-sf-text sm:text-6xl">
              Life happens live.
            </h1>

            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-sf-muted">
              Discover concerts, tech summits, workshops, and live performances. Reserve your seats
              with real-time availability and instant transactional confirmation.
            </p>

            {/* Hero Search */}
            <form
              onSubmit={handleSearch}
              className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center"
            >
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-sf-muted" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search events by name..."
                  aria-label="Search events by name"
                  className="w-full rounded-xl border border-sf-border bg-sf-bg py-3.5 pl-11 pr-4 text-sm text-sf-text placeholder:text-sf-muted/70 focus:border-sf-accent focus:outline-none focus:ring-2 focus:ring-sf-accent/25"
                />
              </div>
              <Button type="submit" size="lg" className="shrink-0">
                Explore Events
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>
          </motion.div>
        </div>
      </section>

      {/* Featured / Upcoming Events */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h2 className="font-display text-2xl font-bold text-sf-text sm:text-3xl">
              Upcoming events
            </h2>
            <p className="mt-1 text-sm text-sf-muted">
              Live inventory synchronized directly with SeatFlux.
            </p>
          </div>
          <Link
            to="/events"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-sf-accent hover:text-sf-accent-soft"
          >
            View all events
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        {!isAuthenticated ? (
          <div className="mt-8 rounded-2xl border border-sf-border bg-sf-surface p-8 text-center">
            <ShieldCheck className="mx-auto h-8 w-8 text-sf-accent" />
            <h3 className="mt-3 font-display text-lg font-semibold text-sf-text">
              Sign in to browse live event inventory
            </h3>
            <p className="mx-auto mt-2 max-w-md text-sm text-sf-muted">
              Create an account or sign in to view upcoming events, filter by venue or price, and
              book seats in real time.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link to="/login">
                <Button variant="primary">Sign in</Button>
              </Link>
              <Link to="/register">
                <Button variant="secondary">Create account</Button>
              </Link>
            </div>
          </div>
        ) : loading ? (
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            <EventCardSkeleton />
            <EventCardSkeleton />
            <EventCardSkeleton />
          </div>
        ) : events.length > 0 ? (
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {events.map((ev) => (
              <EventCard key={ev.id} event={ev} />
            ))}
          </div>
        ) : (
          <div className="mt-8 rounded-2xl border border-sf-border bg-sf-surface p-8 text-center text-sm text-sf-muted">
            No upcoming events are currently scheduled. Check back soon.
          </div>
        )}
      </section>

      {/* Event Categories */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div>
          <h2 className="font-display text-2xl font-bold text-sf-text sm:text-3xl">
            Browse by category
          </h2>
          <p className="mt-1 text-sm text-sf-muted">
            Jump straight into the experiences you care about.
          </p>
        </div>

        <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-4">
          {CATEGORIES.map(({ name, icon: Icon, query }) => (
            <Link
              key={name}
              to={`/events?category=${encodeURIComponent(query)}`}
              className="group flex items-center gap-3.5 rounded-xl border border-sf-border bg-sf-surface p-4 transition-all hover:border-sf-accent/50 hover:bg-sf-elevated"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-sf-accent/10 text-sf-accent transition-colors group-hover:bg-sf-accent group-hover:text-slate-950">
                <Icon className="h-5 w-5" />
              </div>
              <span className="text-sm font-medium text-sf-text">{name}</span>
            </Link>
          ))}
        </div>
      </section>

      {/* How SeatFlux Works */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="rounded-2xl border border-sf-border bg-sf-surface p-8 sm:p-12">
          <div className="max-w-2xl">
            <h2 className="font-display text-2xl font-bold text-sf-text sm:text-3xl">
              How SeatFlux works
            </h2>
            <p className="mt-2 text-sm text-sf-muted">
              Built for reliability from the database transaction up to your digital ticket wallet.
            </p>
          </div>

          <div className="mt-10 grid gap-8 md:grid-cols-3">
            {HOW_IT_WORKS.map(({ step, title, description, icon: Icon }) => (
              <div key={step} className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-sf-accent/10 text-sf-accent">
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="font-display text-xs font-bold tracking-widest text-sf-muted">
                    STEP {step}
                  </span>
                </div>
                <h3 className="font-display text-lg font-semibold text-sf-text">{title}</h3>
                <p className="text-sm leading-relaxed text-sf-muted">{description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
