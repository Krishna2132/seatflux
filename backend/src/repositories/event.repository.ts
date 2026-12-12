import { query } from '../config/database';
import {
  CreateEventInput,
  EventId,
  EventRecord,
  EventSearchFilters,
  UpdateEventInput,
} from '../types/event.types';

const EVENT_COLUMNS =
  'id, event_code, name, description, venue, category, event_date, price, total_seats, available_seats, created_at, updated_at';
const UPCOMING_ORDER_BY = 'ORDER BY event_date ASC, id ASC';
const LIKE_ESCAPE_CLAUSE = "ESCAPE '\\'";
const PG_UNIQUE_VIOLATION = '23505';
const PG_FOREIGN_KEY_VIOLATION = '23503';

function getPgErrorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) {
    return undefined;
  }

  return (error as { code?: string }).code;
}

function createHttpError(message: string, statusCode: number): Error {
  return Object.assign(new Error(message), { statusCode });
}

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

function normalizeDescription(description: string | null): string | null {
  if (description === null) {
    return null;
  }

  const trimmed = description.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export async function createEvent(input: CreateEventInput): Promise<EventRecord> {
  const normalizedCode = input.eventCode.trim().toUpperCase();
  const normalizedName = input.name.trim();
  const normalizedDescription = normalizeDescription(input.description);
  const normalizedVenue = input.venue.trim();
  const normalizedCategory = input.category.trim();

  try {
    const result = await query<EventRecord>(
      `INSERT INTO events (
         event_code,
         name,
         description,
         venue,
         category,
         event_date,
         price,
         total_seats,
         available_seats
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8)
       RETURNING ${EVENT_COLUMNS}`,
      [
        normalizedCode,
        normalizedName,
        normalizedDescription,
        normalizedVenue,
        normalizedCategory,
        input.eventDate,
        input.price,
        input.totalSeats,
      ],
    );

    return result.rows[0];
  } catch (error) {
    if (getPgErrorCode(error) === PG_UNIQUE_VIOLATION) {
      throw createHttpError('An event with this event code already exists', 409);
    }

    throw new Error('Failed to create event record');
  }
}

export async function findEventById(id: EventId): Promise<EventRecord | null> {
  const result = await query<EventRecord>(
    `SELECT ${EVENT_COLUMNS}
     FROM events
     WHERE id = $1
     LIMIT 1`,
    [id],
  );

  return result.rows[0] ?? null;
}

export async function listUpcomingEvents(): Promise<EventRecord[]> {
  return searchUpcomingEvents({});
}

export async function searchUpcomingEvents(filters: EventSearchFilters): Promise<EventRecord[]> {
  const conditions: string[] = ['event_date > NOW()'];
  const params: unknown[] = [];

  const addCondition = (buildClause: (paramRef: string) => string, value: unknown): void => {
    params.push(value);
    conditions.push(buildClause(`$${params.length}`));
  };

  if (filters.name !== undefined) {
    addCondition(
      (paramRef) => `name ILIKE ${paramRef} ${LIKE_ESCAPE_CLAUSE}`,
      `%${escapeLikePattern(filters.name.trim())}%`,
    );
  }

  if (filters.venue !== undefined) {
    addCondition(
      (paramRef) => `venue ILIKE ${paramRef} ${LIKE_ESCAPE_CLAUSE}`,
      `%${escapeLikePattern(filters.venue.trim())}%`,
    );
  }

  if (filters.category !== undefined) {
    addCondition(
      (paramRef) => `LOWER(category) = LOWER(${paramRef})`,
      filters.category.trim(),
    );
  }

  if (filters.startDate !== undefined) {
    addCondition((paramRef) => `event_date >= ${paramRef}`, filters.startDate);
  }

  if (filters.endDate !== undefined) {
    addCondition((paramRef) => `event_date <= ${paramRef}`, filters.endDate);
  }

  if (filters.minPrice !== undefined) {
    addCondition((paramRef) => `price >= ${paramRef}::numeric`, filters.minPrice);
  }

  if (filters.maxPrice !== undefined) {
    addCondition((paramRef) => `price <= ${paramRef}::numeric`, filters.maxPrice);
  }

  const result = await query<EventRecord>(
    `SELECT ${EVENT_COLUMNS}
     FROM events
     WHERE ${conditions.join(' AND ')}
     ${UPCOMING_ORDER_BY}`,
    params,
  );

  return result.rows;
}

export async function updateEvent(
  id: EventId,
  input: UpdateEventInput,
): Promise<EventRecord | null> {
  const assignments: string[] = [];
  const params: unknown[] = [];

  const addAssignment = (column: string, value: unknown): void => {
    params.push(value);
    assignments.push(`${column} = $${params.length}`);
  };

  if (input.eventCode !== undefined) {
    addAssignment('event_code', input.eventCode.trim().toUpperCase());
  }

  if (input.name !== undefined) {
    addAssignment('name', input.name.trim());
  }

  if (input.description !== undefined) {
    addAssignment('description', normalizeDescription(input.description));
  }

  if (input.venue !== undefined) {
    addAssignment('venue', input.venue.trim());
  }

  if (input.category !== undefined) {
    addAssignment('category', input.category.trim());
  }

  if (input.eventDate !== undefined) {
    addAssignment('event_date', input.eventDate);
  }

  if (input.price !== undefined) {
    addAssignment('price', input.price);
  }

  if (assignments.length === 0) {
    return findEventById(id);
  }

  assignments.push('updated_at = NOW()');
  params.push(id);

  try {
    const result = await query<EventRecord>(
      `UPDATE events
       SET ${assignments.join(', ')}
       WHERE id = $${params.length}
       RETURNING ${EVENT_COLUMNS}`,
      params,
    );

    return result.rows[0] ?? null;
  } catch (error) {
    if (getPgErrorCode(error) === PG_UNIQUE_VIOLATION) {
      throw createHttpError('An event with this event code already exists', 409);
    }

    throw new Error('Failed to update event record');
  }
}

export async function deleteEvent(id: EventId): Promise<boolean> {
  try {
    const result = await query<{ id: string }>(
      `DELETE FROM events
       WHERE id = $1
       RETURNING id`,
      [id],
    );

    return (result.rowCount ?? 0) > 0;
  } catch (error) {
    if (getPgErrorCode(error) === PG_FOREIGN_KEY_VIOLATION) {
      throw createHttpError(
        'Event cannot be deleted because it has existing booking history',
        409,
      );
    }

    throw new Error('Failed to delete event record');
  }
}
