import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarX2, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { listUpcomingEvents, searchEvents } from '../../api/events.api';
import { ApiError } from '../../api/client';
import type { EventItem, EventSearchFilters } from '../../types/event.types';
import { EventCard } from '../../components/events/EventCard';
import { Input } from '../../components/common/Input';
import { Button } from '../../components/common/Button';
import { EmptyState, ErrorState, EventCardSkeleton } from '../../components/common/States';

type SortOption = 'date_asc' | 'price_asc' | 'price_desc';

export function EventsPage() {
  const { token } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [name, setName] = useState(searchParams.get('name') ?? '');
  const [venue, setVenue] = useState(searchParams.get('venue') ?? '');
  const [category, setCategory] = useState(searchParams.get('category') ?? '');
  const [startDate, setStartDate] = useState(searchParams.get('startDate') ?? '');
  const [endDate, setEndDate] = useState(searchParams.get('endDate') ?? '');
  const [minPrice, setMinPrice] = useState(searchParams.get('minPrice') ?? '');
  const [maxPrice, setMaxPrice] = useState(searchParams.get('maxPrice') ?? '');
  const [sortBy, setSortBy] = useState<SortOption>('date_asc');

  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showFilters, setShowFilters] = useState(false);

  const activeFilters: EventSearchFilters = useMemo(
    () => ({
      name: name.trim() || undefined,
      venue: venue.trim() || undefined,
      category: category.trim() || undefined,
      startDate: startDate ? new Date(startDate).toISOString() : undefined,
      endDate: endDate ? new Date(`${endDate}T23:59:59.999Z`).toISOString() : undefined,
      minPrice: minPrice.trim() || undefined,
      maxPrice: maxPrice.trim() || undefined,
    }),
    [name, venue, category, startDate, endDate, minPrice, maxPrice],
  );

  const hasFilters = Object.values(activeFilters).some(Boolean);

  const fetchEvents = useCallback(
    async (signal?: AbortSignal) => {
      if (!token) return;
      setLoading(true);
      setError(null);
      try {
        const res = hasFilters
          ? await searchEvents(token, activeFilters, signal)
          : await listUpcomingEvents(token, signal);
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
    [token, hasFilters, activeFilters],
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchEvents(controller.signal);
    return () => controller.abort();
  }, [fetchEvents]);

  const sortedEvents = useMemo(() => {
    const copy = [...events];
    if (sortBy === 'price_asc') {
      copy.sort((a, b) => Number(a.price) - Number(b.price));
    } else if (sortBy === 'price_desc') {
      copy.sort((a, b) => Number(b.price) - Number(a.price));
    } else {
      copy.sort((a, b) => new Date(a.eventDate).getTime() - new Date(b.eventDate).getTime());
    }
    return copy;
  }, [events, sortBy]);

  const handleClearFilters = () => {
    setName('');
    setVenue('');
    setCategory('');
    setStartDate('');
    setEndDate('');
    setMinPrice('');
    setMaxPrice('');
    setSearchParams({});
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-3xl font-bold text-sf-text">Discover Events</h1>
          <p className="mt-1 text-sm text-sf-muted">
            Browse upcoming experiences and filter by venue, category, date, or price.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setShowFilters((prev) => !prev)}
            aria-expanded={showFilters}
          >
            <SlidersHorizontal className="h-4 w-4" />
            {showFilters ? 'Hide filters' : 'Filters'}
          </Button>

          <select
            aria-label="Sort events"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            className="rounded-xl border border-sf-border bg-sf-surface px-3 py-2 text-sm text-sf-text focus:border-sf-accent focus:outline-none"
          >
            <option value="date_asc">Date: Soonest first</option>
            <option value="price_asc">Price: Low to high</option>
            <option value="price_desc">Price: High to low</option>
          </select>
        </div>
      </div>

      {/* Filter Panel */}
      {showFilters && (
        <div className="mt-6 rounded-2xl border border-sf-border bg-sf-surface p-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Input
              label="Event Name"
              placeholder="e.g. Tech Summit"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Input
              label="Venue"
              placeholder="e.g. Mumbai"
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
            />
            <Input
              label="Category"
              placeholder="e.g. Conference"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            />
            <div className="grid grid-cols-2 gap-2">
              <Input
                label="Min Price"
                type="number"
                min="0"
                step="0.01"
                placeholder="0"
                value={minPrice}
                onChange={(e) => setMinPrice(e.target.value)}
              />
              <Input
                label="Max Price"
                type="number"
                min="0"
                step="0.01"
                placeholder="5000"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
              />
            </div>
            <Input
              label="Start Date"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
            <Input
              label="End Date"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>

          {hasFilters && (
            <div className="mt-4 flex justify-end">
              <Button variant="ghost" size="sm" onClick={handleClearFilters}>
                <RotateCcw className="h-3.5 w-3.5" />
                Clear filters
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Results Count */}
      {!loading && !error && (
        <p className="mt-6 text-xs font-medium uppercase tracking-wider text-sf-muted">
          {sortedEvents.length} {sortedEvents.length === 1 ? 'event' : 'events'} found
        </p>
      )}

      {/* Content */}
      <div className="mt-4">
        {loading ? (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            <EventCardSkeleton />
            <EventCardSkeleton />
            <EventCardSkeleton />
          </div>
        ) : error ? (
          <ErrorState message={error} onRetry={() => void fetchEvents()} />
        ) : sortedEvents.length === 0 ? (
          <EmptyState
            icon={<CalendarX2 className="h-6 w-6" />}
            title="No matching events"
            description="Try adjusting or clearing your search filters to see more upcoming events."
            action={
              hasFilters ? (
                <Button variant="secondary" onClick={handleClearFilters}>
                  Clear filters
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {sortedEvents.map((ev) => (
              <EventCard key={ev.id} event={ev} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
