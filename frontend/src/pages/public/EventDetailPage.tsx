import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  MapPin,
  Minus,
  Plus,
  Ticket,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { listUpcomingEvents } from '../../api/events.api';
import { bookEventTickets } from '../../api/bookings.api';
import { ApiError } from '../../api/client';
import type { EventItem } from '../../types/event.types';
import type { PublicBooking } from '../../types/booking.types';
import {
  FALLBACK_EVENT_IMAGE,
  formatCurrency,
  formatEventDate,
  getEventImageUrl,
} from '../../utils/format';
import { calculateBookingTotal, isEventBookable } from '../../utils/event-helpers';
import { Badge } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { ErrorState, Skeleton } from '../../components/common/States';

export function EventDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { token } = useAuth();

  const [event, setEvent] = useState<EventItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [tickets, setTickets] = useState(1);
  const [bookingLoading, setBookingLoading] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [confirmedBooking, setConfirmedBooking] = useState<PublicBooking | null>(null);

  const loadEvent = useCallback(
    async (signal?: AbortSignal) => {
      if (!token || !id) return;
      setLoading(true);
      setError(null);
      try {
        const res = await listUpcomingEvents(token, signal);
        const found = res.events.find((item) => item.id === id) ?? null;
        if (!found) {
          setError('Event not found or no longer upcoming.');
        } else {
          setEvent(found);
          setTickets((prev) => Math.min(Math.max(1, prev), Math.max(1, found.availableSeats)));
        }
      } catch (err) {
        if (signal?.aborted) return;
        setError(err instanceof ApiError ? err.message : 'Unable to load event details.');
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [token, id],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadEvent(controller.signal);
    return () => controller.abort();
  }, [loadEvent]);

  const handleBook = async () => {
    if (!token || !event) return;
    setBookingLoading(true);
    setBookingError(null);
    try {
      const res = await bookEventTickets(token, event.id, { tickets });
      setConfirmedBooking(res.booking);
      await loadEvent();
    } catch (err) {
      setBookingError(
        err instanceof ApiError ? err.message : 'Booking failed. Please try again.',
      );
      await loadEvent();
    } finally {
      setBookingLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
        <Skeleton className="h-72 w-full rounded-2xl" />
        <div className="mt-6 grid gap-6 lg:grid-cols-3">
          <Skeleton className="h-48 lg:col-span-2" />
          <Skeleton className="h-48" />
        </div>
      </div>
    );
  }

  if (error || !event) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <ErrorState message={error ?? 'Event not found.'} onRetry={() => void loadEvent()} />
      </div>
    );
  }

  const bookable = isEventBookable(event);
  const totalAmount = calculateBookingTotal(event.price, tickets);

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <Link
        to="/events"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-sf-muted hover:text-sf-text"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to events
      </Link>

      {/* Hero Banner */}
      <div className="mt-5 overflow-hidden rounded-2xl border border-sf-border bg-sf-surface">
        <div className="relative h-64 w-full sm:h-80">
          <img
            src={getEventImageUrl(event.category)}
            alt={event.name}
            onError={(e) => {
              e.currentTarget.src = FALLBACK_EVENT_IMAGE;
            }}
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/40 to-transparent" />
          <div className="absolute bottom-6 left-6 right-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <Badge variant="accent">{event.category}</Badge>
                <span className="rounded bg-slate-950/70 px-2 py-0.5 font-mono text-xs text-slate-300">
                  {event.eventCode}
                </span>
              </div>
              <h1 className="mt-2 font-display text-2xl font-bold text-white sm:text-4xl">
                {event.name}
              </h1>
            </div>
          </div>
        </div>
      </div>

      {/* Details + Booking Grid */}
      <div className="mt-8 grid gap-8 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <div className="grid gap-4 rounded-2xl border border-sf-border bg-sf-surface p-6 sm:grid-cols-3">
            <div className="flex items-start gap-3">
              <Calendar className="mt-0.5 h-5 w-5 text-sf-accent" />
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-sf-muted">
                  Date & Time
                </p>
                <p className="mt-1 text-sm font-medium text-sf-text">
                  {formatEventDate(event.eventDate)}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <MapPin className="mt-0.5 h-5 w-5 text-sf-accent" />
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-sf-muted">Venue</p>
                <p className="mt-1 text-sm font-medium text-sf-text">{event.venue}</p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Users className="mt-0.5 h-5 w-5 text-sf-accent" />
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-sf-muted">
                  Availability
                </p>
                <p className="mt-1 text-sm font-medium text-sf-text">
                  {event.availableSeats} / {event.totalSeats} seats left
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-sf-border bg-sf-surface p-6">
            <h2 className="font-display text-lg font-semibold text-sf-text">About this event</h2>
            <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-sf-muted">
              {event.description || 'No additional description provided for this event.'}
            </p>
          </div>
        </div>

        {/* Booking Panel */}
        <div>
          <div className="sticky top-24 rounded-2xl border border-sf-border bg-sf-surface p-6">
            {confirmedBooking ? (
              <motion.div
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                className="space-y-4 text-center"
              >
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-sf-success/15 text-sf-success">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <h3 className="font-display text-xl font-bold text-sf-text">Booking Confirmed</h3>
                <p className="text-sm text-sf-muted">
                  {confirmedBooking.tickets}{' '}
                  {confirmedBooking.tickets === 1 ? 'ticket' : 'tickets'} reserved for{' '}
                  {formatCurrency(confirmedBooking.totalPrice)}.
                </p>
                <div className="rounded-xl border border-sf-border bg-sf-elevated p-3 text-left text-xs text-sf-muted">
                  <p>
                    Reference:{' '}
                    <span className="font-mono text-sf-text">{confirmedBooking.id}</span>
                  </p>
                  <p className="mt-1">
                    Status: <span className="font-semibold text-sf-success">CONFIRMED</span>
                  </p>
                </div>
                <div className="flex flex-col gap-2 pt-2">
                  <Link to="/bookings">
                    <Button className="w-full">View in My Bookings</Button>
                  </Link>
                  <Button
                    variant="ghost"
                    onClick={() => setConfirmedBooking(null)}
                    className="w-full"
                  >
                    Book more tickets
                  </Button>
                </div>
              </motion.div>
            ) : (
              <div className="space-y-5">
                <div className="flex items-baseline justify-between border-b border-sf-border pb-4">
                  <span className="text-sm text-sf-muted">Ticket Price</span>
                  <span className="font-display text-2xl font-bold text-sf-text">
                    {formatCurrency(event.price)}
                  </span>
                </div>

                {bookable ? (
                  <>
                    <div>
                      <label className="block text-sm font-medium text-sf-text">
                        Select Tickets
                      </label>
                      <div className="mt-2 flex items-center justify-between rounded-xl border border-sf-border bg-sf-bg p-2">
                        <button
                          type="button"
                          onClick={() => setTickets((t) => Math.max(1, t - 1))}
                          disabled={tickets <= 1 || bookingLoading}
                          aria-label="Decrease ticket quantity"
                          className="rounded-lg p-2 text-sf-muted hover:bg-sf-elevated hover:text-sf-text disabled:opacity-40"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <span className="font-display text-lg font-semibold text-sf-text">
                          {tickets}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setTickets((t) => Math.min(event.availableSeats, t + 1))
                          }
                          disabled={tickets >= event.availableSeats || bookingLoading}
                          aria-label="Increase ticket quantity"
                          className="rounded-lg p-2 text-sf-muted hover:bg-sf-elevated hover:text-sf-text disabled:opacity-40"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between border-t border-sf-border pt-4 text-sm">
                      <span className="text-sf-muted">Total ({tickets}x)</span>
                      <span className="font-display text-xl font-bold text-sf-accent">
                        {formatCurrency(totalAmount)}
                      </span>
                    </div>

                    {bookingError && (
                      <div
                        role="alert"
                        className="rounded-xl border border-sf-error/30 bg-sf-error/10 p-3 text-xs text-sf-error"
                      >
                        {bookingError}
                      </div>
                    )}

                    <Button
                      onClick={() => void handleBook()}
                      loading={bookingLoading}
                      className="w-full"
                      size="lg"
                    >
                      <Ticket className="h-4 w-4" />
                      Confirm Booking
                    </Button>
                  </>
                ) : (
                  <div className="rounded-xl border border-sf-border bg-sf-elevated p-4 text-center">
                    <Badge variant="error">
                      {event.availableSeats === 0 ? 'Sold Out' : 'Unavailable'}
                    </Badge>
                    <p className="mt-2 text-xs text-sf-muted">
                      {event.availableSeats === 0
                        ? 'All seats for this event have been reserved.'
                        : 'This event has already started and is no longer bookable.'}
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
