import { Link } from 'react-router-dom';
import { Calendar, MapPin, Users } from 'lucide-react';
import { PublicEvent } from '../../types/event.types';
import { isEventBookable } from '../../utils/event-helpers';
import { FALLBACK_EVENT_IMAGE, formatCurrency, formatEventDate, getEventImageUrl } from '../../utils/format';
import { Badge } from '../common/Badge';
import { Button } from '../common/Button';

export function EventCard({ event }: { event: PublicEvent }) {
  const bookable = isEventBookable(event);
  const isSoldOut = event.availableSeats === 0;
  const isPast = new Date(event.eventDate).getTime() <= Date.now();

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-sf-border bg-sf-surface transition-all duration-200 hover:-translate-y-0.5 hover:border-sf-accent/50">
      <div className="relative h-48 overflow-hidden bg-sf-elevated">
        <img
          src={getEventImageUrl(event.category)}
          alt={event.name}
          onError={(e) => {
            e.currentTarget.src = FALLBACK_EVENT_IMAGE;
          }}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          loading="lazy"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-transparent to-transparent" />
        <div className="absolute left-3 right-3 top-3 flex items-center justify-between gap-2">
          <Badge variant="accent" className="bg-slate-950/80 backdrop-blur-sm">
            {event.category}
          </Badge>
          {isPast ? (
            <Badge variant="neutral" className="bg-slate-950/80">
              Ended
            </Badge>
          ) : isSoldOut ? (
            <Badge variant="error" className="bg-slate-950/80">
              Sold Out
            </Badge>
          ) : (
            <Badge variant="success" className="bg-slate-950/80">
              Available
            </Badge>
          )}
        </div>
        <div className="absolute bottom-3 left-3 right-3 flex items-baseline justify-between text-white">
          <span className="font-display text-lg font-bold">{formatCurrency(event.price)}</span>
          <span className="flex items-center gap-1 text-xs text-slate-200">
            <Users className="h-3.5 w-3.5 text-sf-accent-soft" />
            {event.availableSeats} / {event.totalSeats} left
          </span>
        </div>
      </div>

      <div className="flex flex-1 flex-col justify-between p-5">
        <div>
          <h3 className="font-display text-lg font-semibold leading-snug text-sf-text line-clamp-1">
            {event.name}
          </h3>
          <div className="mt-3 space-y-1.5 text-xs text-sf-muted">
            <p className="flex items-center gap-2">
              <Calendar className="h-3.5 w-3.5 shrink-0 text-sf-accent" />
              <span>{formatEventDate(event.eventDate)}</span>
            </p>
            <p className="flex items-center gap-2">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-sf-accent" />
              <span className="truncate">{event.venue}</span>
            </p>
          </div>
        </div>

        <div className="mt-5">
          <Link to={`/events/${event.id}`}>
            <Button variant={bookable ? 'primary' : 'secondary'} className="w-full" size="sm">
              {bookable ? 'View Event' : 'View Details'}
            </Button>
          </Link>
        </div>
      </div>
    </article>
  );
}
