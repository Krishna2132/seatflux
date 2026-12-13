import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Save } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { createEvent, listUpcomingEvents, updateEvent } from '../../api/events.api';
import { ApiError } from '../../api/client';
import { Input } from '../../components/common/Input';
import { Button } from '../../components/common/Button';
import { Skeleton } from '../../components/common/States';

function toLocalDateTimeInput(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

export function AdminEventFormPage() {
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);
  const { token } = useAuth();
  const navigate = useNavigate();

  const [eventCode, setEventCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [venue, setVenue] = useState('');
  const [category, setCategory] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [price, setPrice] = useState('');
  const [totalSeats, setTotalSeats] = useState('');

  const [initialLoading, setInitialLoading] = useState(isEdit);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isEdit || !id || !token) return;
    const controller = new AbortController();
    setInitialLoading(true);
    listUpcomingEvents(token, controller.signal)
      .then((res) => {
        const found = res.events.find((e) => e.id === id);
        if (!found) {
          setError('Event not found.');
          return;
        }
        setEventCode(found.eventCode);
        setName(found.name);
        setDescription(found.description ?? '');
        setVenue(found.venue);
        setCategory(found.category);
        setEventDate(toLocalDateTimeInput(found.eventDate));
        setPrice(String(found.price));
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(err instanceof ApiError ? err.message : 'Unable to load event.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setInitialLoading(false);
        }
      });

    return () => controller.abort();
  }, [isEdit, id, token]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setError(null);

    const parsedDate = new Date(eventDate);
    if (Number.isNaN(parsedDate.getTime())) {
      setError('Please provide a valid event date and time.');
      return;
    }

    const parsedPrice = Number(price);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setError('Price must be a valid non-negative number.');
      return;
    }

    setSubmitting(true);
    try {
      if (isEdit && id) {
        await updateEvent(token, id, {
          eventCode: eventCode.trim(),
          name: name.trim(),
          description: description.trim() || undefined,
          venue: venue.trim(),
          category: category.trim(),
          eventDate: parsedDate.toISOString(),
          price: parsedPrice,
        });
      } else {
        const parsedSeats = Number(totalSeats);
        if (!Number.isInteger(parsedSeats) || parsedSeats <= 0) {
          setError('Total seats must be a positive whole number.');
          setSubmitting(false);
          return;
        }

        await createEvent(token, {
          eventCode: eventCode.trim(),
          name: name.trim(),
          description: description.trim() || undefined,
          venue: venue.trim(),
          category: category.trim(),
          eventDate: parsedDate.toISOString(),
          price: parsedPrice,
          totalSeats: parsedSeats,
        });
      }
      navigate('/admin/events');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save event.');
    } finally {
      setSubmitting(false);
    }
  };

  if (initialLoading) {
    return <Skeleton className="h-96 w-full rounded-2xl" />;
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Link
        to="/admin/events"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-sf-muted hover:text-sf-text"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Manage Events
      </Link>

      <div className="rounded-2xl border border-sf-border bg-sf-surface p-6 sm:p-8">
        <h1 className="font-display text-2xl font-bold text-sf-text">
          {isEdit ? 'Edit Event' : 'Create Event'}
        </h1>
        <p className="mt-1 text-sm text-sf-muted">
          {isEdit
            ? 'Update event metadata. Use Add Seats in Manage Events to change capacity.'
            : 'Publish a new upcoming event to SeatFlux.'}
        </p>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Event Code"
              placeholder="EVT-2027-001"
              value={eventCode}
              onChange={(e) => setEventCode(e.target.value)}
              required
            />
            <Input
              label="Category"
              placeholder="Conference"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              required
            />
          </div>

          <Input
            label="Event Name"
            placeholder="Technology Summit 2027"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />

          <Input
            label="Venue"
            placeholder="Mumbai Convention Centre"
            value={venue}
            onChange={(e) => setVenue(e.target.value)}
            required
          />

          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-sf-text">Description</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional event description..."
              className="w-full rounded-xl border border-sf-border bg-sf-bg px-3.5 py-2.5 text-sm text-sf-text placeholder:text-sf-muted/70 focus:border-sf-accent focus:outline-none focus:ring-2 focus:ring-sf-accent/25"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Event Date & Time"
              type="datetime-local"
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              required
            />
            <Input
              label="Ticket Price (INR)"
              type="number"
              min="0"
              step="0.01"
              placeholder="499.00"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              required
            />
          </div>

          {!isEdit && (
            <Input
              label="Total Seats"
              type="number"
              min="1"
              step="1"
              placeholder="100"
              value={totalSeats}
              onChange={(e) => setTotalSeats(e.target.value)}
              required
            />
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-sf-error/30 bg-sf-error/10 p-3 text-xs text-sf-error"
            >
              {error}
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <Link to="/admin/events">
              <Button type="button" variant="secondary">
                Cancel
              </Button>
            </Link>
            <Button type="submit" loading={submitting}>
              <Save className="h-4 w-4" />
              {isEdit ? 'Save Changes' : 'Create Event'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
