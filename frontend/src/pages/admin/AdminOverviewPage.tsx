import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Calendar, PlusCircle, Ticket, Users } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { listUpcomingEvents } from '../../api/events.api';
import { ApiError } from '../../api/client';
import type { EventItem } from '../../types/event.types';
import { Button } from '../../components/common/Button';
import { ErrorState, Skeleton } from '../../components/common/States';

export function AdminOverviewPage() {
  const { token } = useAuth();
  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadEvents = useCallback(
    async (signal?: AbortSignal) => {
      if (!token) return;
      setLoading(true);
      setError(null);
      try {
        const res = await listUpcomingEvents(token, signal);
        setEvents(res.events);
      } catch (err) {
        if (signal?.aborted) return;
        setError(err instanceof ApiError ? err.message : 'Unable to load admin overview.');
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [token],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadEvents(controller.signal);
    return () => controller.abort();
  }, [loadEvents]);

  const stats = useMemo(() => {
    const totalEvents = events.length;
    const soldOutEvents = events.filter((e) => e.availableSeats === 0).length;
    const totalCapacity = events.reduce((acc, e) => acc + e.totalSeats, 0);
    const availableSeats = events.reduce((acc, e) => acc + e.availableSeats, 0);
    const occupiedSeats = totalCapacity - availableSeats;

    return {
      totalEvents,
      soldOutEvents,
      totalCapacity,
      availableSeats,
      occupiedSeats,
    };
  }, [events]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-sf-text sm:text-3xl">
            Admin Overview
          </h1>
          <p className="mt-1 text-sm text-sf-muted">
            Live inventory metrics across all upcoming events.
          </p>
        </div>

        <Link to="/admin/events/new">
          <Button>
            <PlusCircle className="h-4 w-4" />
            Create Event
          </Button>
        </Link>
      </div>

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
      ) : error ? (
        <ErrorState message={error} onRetry={() => void loadEvents()} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-2xl border border-sf-border bg-sf-surface p-5">
              <div className="flex items-center justify-between text-sf-muted">
                <span className="text-xs font-medium uppercase tracking-wider">
                  Upcoming Events
                </span>
                <Calendar className="h-4 w-4 text-sf-accent" />
              </div>
              <p className="mt-3 font-display text-3xl font-bold text-sf-text">
                {stats.totalEvents}
              </p>
            </div>

            <div className="rounded-2xl border border-sf-border bg-sf-surface p-5">
              <div className="flex items-center justify-between text-sf-muted">
                <span className="text-xs font-medium uppercase tracking-wider">Sold Out</span>
                <AlertCircle className="h-4 w-4 text-sf-warning" />
              </div>
              <p className="mt-3 font-display text-3xl font-bold text-sf-text">
                {stats.soldOutEvents}
              </p>
            </div>

            <div className="rounded-2xl border border-sf-border bg-sf-surface p-5">
              <div className="flex items-center justify-between text-sf-muted">
                <span className="text-xs font-medium uppercase tracking-wider">Total Capacity</span>
                <Users className="h-4 w-4 text-sf-accent" />
              </div>
              <p className="mt-3 font-display text-3xl font-bold text-sf-text">
                {stats.totalCapacity}
              </p>
            </div>

            <div className="rounded-2xl border border-sf-border bg-sf-surface p-5">
              <div className="flex items-center justify-between text-sf-muted">
                <span className="text-xs font-medium uppercase tracking-wider">
                  Available Seats
                </span>
                <Ticket className="h-4 w-4 text-sf-success" />
              </div>
              <p className="mt-3 font-display text-3xl font-bold text-sf-success">
                {stats.availableSeats}
              </p>
            </div>

            <div className="rounded-2xl border border-sf-border bg-sf-surface p-5">
              <div className="flex items-center justify-between text-sf-muted">
                <span className="text-xs font-medium uppercase tracking-wider">Occupied Seats</span>
                <Ticket className="h-4 w-4 text-sf-accent-soft" />
              </div>
              <p className="mt-3 font-display text-3xl font-bold text-sf-text">
                {stats.occupiedSeats}
              </p>
            </div>
          </div>

          <p className="text-xs text-sf-muted">
            Scope note: Metrics are computed strictly from upcoming events returned by{' '}
            <code className="rounded bg-sf-elevated px-1.5 py-0.5 text-sf-text">
              GET /api/events
            </code>
            .
          </p>

          {/* Capacity Breakdown */}
          {events.length > 0 && (
            <div className="rounded-2xl border border-sf-border bg-sf-surface p-6">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-semibold text-sf-text">
                  Seat Occupancy by Event
                </h2>
                <Link
                  to="/admin/events"
                  className="text-xs font-medium text-sf-accent hover:text-sf-accent-soft"
                >
                  Manage all events
                </Link>
              </div>
              <div className="mt-5 space-y-4">
                {events.slice(0, 6).map((ev) => {
                  const occupied = ev.totalSeats - ev.availableSeats;
                  const pct = ev.totalSeats > 0 ? Math.round((occupied / ev.totalSeats) * 100) : 0;
                  return (
                    <div key={ev.id} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-sf-text">{ev.name}</span>
                        <span className="text-sf-muted">
                          {occupied} / {ev.totalSeats} occupied ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-sf-elevated">
                        <div
                          className="h-full rounded-full bg-sf-accent transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
