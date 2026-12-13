import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Edit, Plus, PlusCircle, Search, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { addEventSeats, deleteEvent, listUpcomingEvents } from '../../api/events.api';
import { ApiError } from '../../api/client';
import type { EventItem } from '../../types/event.types';
import { formatCurrency, formatEventDate } from '../../utils/format';
import { Badge } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Input';
import { Modal } from '../../components/common/Modal';
import { EmptyState, ErrorState, Skeleton } from '../../components/common/States';

export function AdminEventsPage() {
  const { token } = useAuth();
  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterText, setFilterText] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<EventItem | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [seatTarget, setSeatTarget] = useState<EventItem | null>(null);
  const [seatsToAdd, setSeatsToAdd] = useState('10');
  const [seatLoading, setSeatLoading] = useState(false);
  const [seatError, setSeatError] = useState<string | null>(null);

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
        setError(err instanceof ApiError ? err.message : 'Unable to load events.');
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

  const filteredEvents = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return events;
    return events.filter(
      (ev) =>
        ev.name.toLowerCase().includes(q) ||
        ev.eventCode.toLowerCase().includes(q) ||
        ev.venue.toLowerCase().includes(q),
    );
  }, [events, filterText]);

  const handleDelete = async () => {
    if (!token || !deleteTarget) return;
    setDeleteLoading(true);
    setDeleteError(null);
    try {
      await deleteEvent(token, deleteTarget.id);
      setDeleteTarget(null);
      await loadEvents();
    } catch (err) {
      setDeleteError(err instanceof ApiError ? err.message : 'Unable to delete event.');
    } finally {
      setDeleteLoading(false);
    }
  };

  const handleAddSeats = async () => {
    if (!token || !seatTarget) return;
    const parsed = Number(seatsToAdd);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      setSeatError('Please enter a positive whole number of seats.');
      return;
    }

    setSeatLoading(true);
    setSeatError(null);
    try {
      await addEventSeats(token, seatTarget.id, { seats: parsed });
      setSeatTarget(null);
      await loadEvents();
    } catch (err) {
      setSeatError(err instanceof ApiError ? err.message : 'Unable to add seats.');
    } finally {
      setSeatLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-sf-text sm:text-3xl">
            Manage Events
          </h1>
          <p className="mt-1 text-sm text-sf-muted">
            Create, update, delete, or add seat capacity to upcoming events.
          </p>
        </div>

        <Link to="/admin/events/new">
          <Button>
            <PlusCircle className="h-4 w-4" />
            Create Event
          </Button>
        </Link>
      </div>

      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-sf-muted" />
        <input
          type="text"
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          placeholder="Filter by name, code, or venue..."
          aria-label="Filter events"
          className="w-full rounded-xl border border-sf-border bg-sf-surface py-2.5 pl-10 pr-4 text-sm text-sf-text placeholder:text-sf-muted/70 focus:border-sf-accent focus:outline-none"
        />
      </div>

      {loading ? (
        <Skeleton className="h-64 w-full rounded-2xl" />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void loadEvents()} />
      ) : filteredEvents.length === 0 ? (
        <EmptyState
          title="No events found"
          description="Create an event or adjust your filter."
          action={
            <Link to="/admin/events/new">
              <Button>Create Event</Button>
            </Link>
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-sf-border bg-sf-surface">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-sf-border bg-sf-elevated/60 text-xs uppercase tracking-wider text-sf-muted">
              <tr>
                <th className="px-4 py-3.5">Code</th>
                <th className="px-4 py-3.5">Event</th>
                <th className="px-4 py-3.5">Date</th>
                <th className="px-4 py-3.5">Price</th>
                <th className="px-4 py-3.5">Seats</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sf-border">
              {filteredEvents.map((ev) => (
                <tr key={ev.id} className="hover:bg-sf-elevated/40">
                  <td className="whitespace-nowrap px-4 py-3.5 font-mono text-xs text-sf-muted">
                    {ev.eventCode}
                  </td>
                  <td className="px-4 py-3.5">
                    <p className="font-medium text-sf-text">{ev.name}</p>
                    <p className="text-xs text-sf-muted">
                      {ev.category} · {ev.venue}
                    </p>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5 text-xs text-sf-muted">
                    {formatEventDate(ev.eventDate)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5 font-medium text-sf-text">
                    {formatCurrency(ev.price)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5 text-xs text-sf-muted">
                    {ev.availableSeats} / {ev.totalSeats}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5">
                    <Badge variant={ev.availableSeats > 0 ? 'success' : 'error'}>
                      {ev.availableSeats > 0 ? 'Available' : 'Sold Out'}
                    </Badge>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setSeatError(null);
                          setSeatsToAdd('10');
                          setSeatTarget(ev);
                        }}
                        aria-label={`Add seats to ${ev.name}`}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Seats
                      </Button>
                      <Link to={`/admin/events/${ev.id}/edit`}>
                        <Button variant="ghost" size="sm" aria-label={`Edit ${ev.name}`}>
                          <Edit className="h-3.5 w-3.5" />
                        </Button>
                      </Link>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setDeleteError(null);
                          setDeleteTarget(ev);
                        }}
                        aria-label={`Delete ${ev.name}`}
                        className="text-sf-error hover:bg-sf-error/10 hover:text-sf-error"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleteLoading) setDeleteTarget(null);
        }}
        title="Delete Event"
      >
        {deleteTarget && (
          <div className="space-y-4">
            <p className="text-sm text-sf-muted">
              Are you sure you want to delete{' '}
              <span className="font-semibold text-sf-text">{deleteTarget.name}</span>? Events with
              existing booking history cannot be deleted.
            </p>
            {deleteError && (
              <div
                role="alert"
                className="rounded-xl border border-sf-error/30 bg-sf-error/10 p-3 text-xs text-sf-error"
              >
                {deleteError}
              </div>
            )}
            <div className="flex justify-end gap-3">
              <Button
                variant="secondary"
                onClick={() => setDeleteTarget(null)}
                disabled={deleteLoading}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                loading={deleteLoading}
                onClick={() => void handleDelete()}
              >
                Delete Event
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Add Seats Modal */}
      <Modal
        open={Boolean(seatTarget)}
        onClose={() => {
          if (!seatLoading) setSeatTarget(null);
        }}
        title="Add Seat Capacity"
      >
        {seatTarget && (
          <div className="space-y-4">
            <p className="text-sm text-sf-muted">
              Current inventory for{' '}
              <span className="font-semibold text-sf-text">{seatTarget.name}</span>:{' '}
              {seatTarget.availableSeats} available of {seatTarget.totalSeats} total seats.
            </p>
            <Input
              label="Additional Seats"
              type="number"
              min="1"
              step="1"
              value={seatsToAdd}
              onChange={(e) => setSeatsToAdd(e.target.value)}
            />
            {seatError && (
              <div
                role="alert"
                className="rounded-xl border border-sf-error/30 bg-sf-error/10 p-3 text-xs text-sf-error"
              >
                {seatError}
              </div>
            )}
            <div className="flex justify-end gap-3">
              <Button
                variant="secondary"
                onClick={() => setSeatTarget(null)}
                disabled={seatLoading}
              >
                Cancel
              </Button>
              <Button loading={seatLoading} onClick={() => void handleAddSeats()}>
                Add Seats
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
