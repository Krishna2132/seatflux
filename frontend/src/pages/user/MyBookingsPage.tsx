import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, MapPin, Ticket, XCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { cancelBooking, getMyBookings } from '../../api/bookings.api';
import { ApiError } from '../../api/client';
import type { BookingHistoryItem } from '../../types/booking.types';
import { formatCurrency, formatEventDate } from '../../utils/format';
import { isBookingCancellable } from '../../utils/event-helpers';
import { Badge } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { Modal } from '../../components/common/Modal';
import { EmptyState, ErrorState, Skeleton } from '../../components/common/States';

type BookingTab = 'all' | 'upcoming' | 'past' | 'cancelled';

export function MyBookingsPage() {
  const { token } = useAuth();
  const [bookings, setBookings] = useState<BookingHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<BookingTab>('all');

  const [cancelTarget, setCancelTarget] = useState<BookingHistoryItem | null>(null);
  const [cancelLoading, setCancelLoading] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const loadBookings = useCallback(
    async (signal?: AbortSignal) => {
      if (!token) return;
      setLoading(true);
      setError(null);
      try {
        const res = await getMyBookings(token, signal);
        setBookings(res.bookings);
      } catch (err) {
        if (signal?.aborted) return;
        setError(err instanceof ApiError ? err.message : 'Unable to load bookings.');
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
    void loadBookings(controller.signal);
    return () => controller.abort();
  }, [loadBookings]);

  const filteredBookings = useMemo(() => {
    const now = Date.now();
    return bookings.filter((b) => {
      if (tab === 'cancelled') return b.status === 'CANCELLED';
      if (tab === 'upcoming') {
        return b.status === 'CONFIRMED' && new Date(b.eventDate).getTime() > now;
      }
      if (tab === 'past') {
        return b.status === 'CONFIRMED' && new Date(b.eventDate).getTime() <= now;
      }
      return true;
    });
  }, [bookings, tab]);

  const handleConfirmCancel = async () => {
    if (!token || !cancelTarget) return;
    setCancelLoading(true);
    setCancelError(null);
    try {
      await cancelBooking(token, cancelTarget.id);
      setCancelTarget(null);
      await loadBookings();
    } catch (err) {
      setCancelError(err instanceof ApiError ? err.message : 'Unable to cancel booking.');
    } finally {
      setCancelLoading(false);
    }
  };

  const tabs: { id: BookingTab; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'upcoming', label: 'Upcoming' },
    { id: 'past', label: 'Past' },
    { id: 'cancelled', label: 'Cancelled' },
  ];

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-3xl font-bold text-sf-text">My Bookings</h1>
          <p className="mt-1 text-sm text-sf-muted">
            Your digital ticket wallet with confirmed and cancelled reservations.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 rounded-xl border border-sf-border bg-sf-surface p-1">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                tab === t.id
                  ? 'bg-sf-accent text-slate-950'
                  : 'text-sf-muted hover:text-sf-text'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-8 space-y-4">
        {loading ? (
          <>
            <Skeleton className="h-36 w-full rounded-2xl" />
            <Skeleton className="h-36 w-full rounded-2xl" />
          </>
        ) : error ? (
          <ErrorState message={error} onRetry={() => void loadBookings()} />
        ) : filteredBookings.length === 0 ? (
          <EmptyState
            icon={<Ticket className="h-6 w-6" />}
            title="No bookings found"
            description={
              tab === 'all'
                ? 'You have not booked any events yet.'
                : `No ${tab} bookings in your wallet.`
            }
            action={
              <Link to="/events">
                <Button>Explore Events</Button>
              </Link>
            }
          />
        ) : (
          filteredBookings.map((booking) => {
            const cancellable = isBookingCancellable(booking);
            return (
              <article
                key={booking.id}
                className="relative overflow-hidden rounded-2xl border border-sf-border bg-sf-surface p-6 transition-colors hover:border-sf-accent/40"
              >
                <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={booking.status === 'CONFIRMED' ? 'success' : 'error'}>
                        {booking.status}
                      </Badge>
                      <Badge variant="neutral">{booking.eventCategory}</Badge>
                      <span className="font-mono text-xs text-sf-muted">
                        #{booking.id.slice(0, 8)}
                      </span>
                    </div>

                    <h2 className="font-display text-xl font-bold text-sf-text">
                      {booking.eventName}
                    </h2>

                    <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-sf-muted">
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5 text-sf-accent" />
                        {formatEventDate(booking.eventDate)}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-sf-accent" />
                        {booking.eventVenue}
                      </span>
                    </div>

                    <p className="text-xs text-sf-muted">
                      Booked on {formatEventDate(booking.bookedAt)}
                      {booking.cancelledAt && ` · Cancelled on ${formatEventDate(booking.cancelledAt)}`}
                    </p>
                  </div>

                  <div className="flex flex-col items-start gap-3 border-t border-dashed border-sf-border pt-4 md:items-end md:border-l md:border-t-0 md:pl-6 md:pt-0">
                    <div className="text-left md:text-right">
                      <p className="text-xs text-sf-muted">
                        {booking.tickets} {booking.tickets === 1 ? 'ticket' : 'tickets'} ×{' '}
                        {formatCurrency(booking.unitPrice)}
                      </p>
                      <p className="font-display text-2xl font-bold text-sf-text">
                        {formatCurrency(booking.totalPrice)}
                      </p>
                    </div>

                    {cancellable && (
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => {
                          setCancelError(null);
                          setCancelTarget(booking);
                        }}
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Cancel Booking
                      </Button>
                    )}
                  </div>
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* Cancellation Confirmation Modal */}
      <Modal
        open={Boolean(cancelTarget)}
        onClose={() => {
          if (!cancelLoading) setCancelTarget(null);
        }}
        title="Cancel Booking"
      >
        {cancelTarget && (
          <div className="space-y-4">
            <p className="text-sm text-sf-muted">
              Are you sure you want to cancel your booking for{' '}
              <span className="font-semibold text-sf-text">{cancelTarget.eventName}</span>? This
              will release {cancelTarget.tickets}{' '}
              {cancelTarget.tickets === 1 ? 'seat' : 'seats'} back to the event inventory.
            </p>

            {cancelError && (
              <div
                role="alert"
                className="rounded-xl border border-sf-error/30 bg-sf-error/10 p-3 text-xs text-sf-error"
              >
                {cancelError}
              </div>
            )}

            <div className="flex justify-end gap-3 pt-2">
              <Button
                variant="secondary"
                onClick={() => setCancelTarget(null)}
                disabled={cancelLoading}
              >
                Keep Booking
              </Button>
              <Button
                variant="danger"
                loading={cancelLoading}
                onClick={() => void handleConfirmCancel()}
              >
                Confirm Cancellation
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
