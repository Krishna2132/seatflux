import { PoolClient } from 'pg';
import { getClient, query } from '../config/database';
import {
  BookingHistoryRecord,
  BookingId,
  BookingRecord,
  BookingTransactionResult,
} from '../types/booking.types';
import { EventId } from '../types/event.types';

export interface CreateBookingRepoParams {
  userId: string;
  eventId: EventId;
  tickets: number;
}

export interface CreateBookingRepoOptions {
  afterInventoryUpdateHook?: () => Promise<void> | void;
}

export interface CancelBookingRepoParams {
  bookingId: BookingId;
  userId: string;
}

export interface CancelBookingRepoOptions {
  afterBookingUpdateHook?: () => Promise<void> | void;
  afterSeatRestorationHook?: () => Promise<void> | void;
}

interface LockedEventRow {
  id: string;
  event_date: Date;
  price: string;
  available_seats: number;
}

interface InitialBookingLookupRow {
  id: string;
  user_id: string;
  event_id: string;
}

interface LockedCancellationEventRow {
  id: string;
  event_date: Date;
}

const BOOKING_COLUMNS =
  'id, user_id, event_id, tickets, unit_price, total_price, status, booked_at, cancelled_at, updated_at';

const PG_NUMERIC_VALUE_OUT_OF_RANGE = '22003';
const PG_FOREIGN_KEY_VIOLATION = '23503';

function createHttpError(message: string, statusCode: number): Error & { statusCode: number } {
  return Object.assign(new Error(message), { statusCode });
}

function getPgErrorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) {
    return undefined;
  }

  return (error as { code?: string }).code;
}

function hasClientStatusCode(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }

  const statusCode = (error as { statusCode?: unknown }).statusCode;
  return typeof statusCode === 'number' && statusCode >= 400 && statusCode < 500;
}

async function withTransaction<T>(
  operation: (client: PoolClient) => Promise<T>,
  fallbackMessage: string,
): Promise<T> {
  const client = await getClient();
  let transactionStarted = false;

  try {
    await client.query('BEGIN');
    transactionStarted = true;

    const result = await operation(client);

    await client.query('COMMIT');
    transactionStarted = false;
    return result;
  } catch (error) {
    if (transactionStarted) {
      await client.query('ROLLBACK').catch(() => undefined);
    }

    if (hasClientStatusCode(error)) {
      throw error;
    }

    const pgCode = getPgErrorCode(error);
    if (pgCode === PG_NUMERIC_VALUE_OUT_OF_RANGE) {
      throw createHttpError('Booking total exceeds maximum supported monetary amount', 400);
    }

    if (pgCode === PG_FOREIGN_KEY_VIOLATION) {
      throw createHttpError('Referenced booking entity is no longer valid', 409);
    }

    throw new Error(fallbackMessage);
  } finally {
    client.release();
  }
}

async function hasEventStarted(client: PoolClient, eventDate: Date): Promise<boolean> {
  const clockResult = await client.query<{ has_started: boolean }>(
    'SELECT ($1::timestamptz <= clock_timestamp()) AS has_started',
    [eventDate],
  );
  return Boolean(clockResult.rows[0]?.has_started);
}

export async function createBooking(
  params: CreateBookingRepoParams,
  options?: CreateBookingRepoOptions,
): Promise<BookingTransactionResult> {
  return withTransaction(async (client) => {
    const lockResult = await client.query<LockedEventRow>(
      `SELECT id, event_date, price, available_seats
       FROM events
       WHERE id = $1
       FOR UPDATE`,
      [params.eventId],
    );

    const lockedEvent = lockResult.rows[0];
    if (!lockedEvent) {
      throw createHttpError('Event not found', 404);
    }

    if (await hasEventStarted(client, lockedEvent.event_date)) {
      throw createHttpError('Event has already started or passed', 409);
    }

    if (lockedEvent.available_seats < params.tickets) {
      throw createHttpError('Insufficient available seats for this event', 409);
    }

    const updateResult = await client.query<{ available_seats: number }>(
      `UPDATE events
       SET available_seats = available_seats - $1,
           updated_at = NOW()
       WHERE id = $2
         AND available_seats >= $1
         AND event_date > clock_timestamp()
       RETURNING available_seats`,
      [params.tickets, params.eventId],
    );

    if (updateResult.rowCount !== 1) {
      throw createHttpError('Event is no longer available for booking', 409);
    }

    if (options?.afterInventoryUpdateHook) {
      await options.afterInventoryUpdateHook();
    }

    const insertResult = await client.query<BookingRecord>(
      `INSERT INTO bookings (
         user_id,
         event_id,
         tickets,
         unit_price,
         total_price,
         status
       )
       VALUES ($1, $2, $3, $4::numeric(10, 2), ($4::numeric(10, 2) * $3::integer), 'CONFIRMED')
       RETURNING ${BOOKING_COLUMNS}`,
      [params.userId, params.eventId, params.tickets, lockedEvent.price],
    );

    return {
      booking: insertResult.rows[0],
      remainingSeats: updateResult.rows[0].available_seats,
    };
  }, 'Unable to complete booking transaction');
}

export async function cancelBooking(
  params: CancelBookingRepoParams,
  options?: CancelBookingRepoOptions,
): Promise<BookingTransactionResult> {
  return withTransaction(async (client) => {
    const initialLookup = await client.query<InitialBookingLookupRow>(
      `SELECT id, user_id, event_id
       FROM bookings
       WHERE id = $1`,
      [params.bookingId],
    );

    const initialBooking = initialLookup.rows[0];
    if (!initialBooking) {
      throw createHttpError('Booking not found', 404);
    }

    if (initialBooking.user_id !== params.userId) {
      throw createHttpError('You are not authorized to cancel this booking', 403);
    }

    const lockedEventResult = await client.query<LockedCancellationEventRow>(
      `SELECT id, event_date
       FROM events
       WHERE id = $1
       FOR UPDATE`,
      [initialBooking.event_id],
    );

    const lockedEvent = lockedEventResult.rows[0];
    if (!lockedEvent) {
      throw createHttpError('Event not found', 404);
    }

    const lockedBookingResult = await client.query<BookingRecord>(
      `SELECT ${BOOKING_COLUMNS}
       FROM bookings
       WHERE id = $1
       FOR UPDATE`,
      [params.bookingId],
    );

    const lockedBooking = lockedBookingResult.rows[0];
    if (!lockedBooking) {
      throw createHttpError('Booking not found', 404);
    }

    if (lockedBooking.event_id !== lockedEvent.id) {
      throw createHttpError('Booking event reference mismatch', 409);
    }

    if (lockedBooking.user_id !== params.userId) {
      throw createHttpError('You are not authorized to cancel this booking', 403);
    }

    if (lockedBooking.status !== 'CONFIRMED') {
      throw createHttpError('Booking has already been cancelled', 409);
    }

    if (await hasEventStarted(client, lockedEvent.event_date)) {
      throw createHttpError('Cannot cancel booking because the event has already started or passed', 409);
    }

    const cancelResult = await client.query<BookingRecord>(
      `UPDATE bookings
       SET status = 'CANCELLED',
           cancelled_at = statement_timestamp(),
           updated_at = statement_timestamp()
       WHERE id = $1
         AND user_id = $2
         AND status = 'CONFIRMED'
       RETURNING ${BOOKING_COLUMNS}`,
      [params.bookingId, params.userId],
    );

    if (cancelResult.rowCount !== 1) {
      throw createHttpError('Booking has already been cancelled', 409);
    }

    if (options?.afterBookingUpdateHook) {
      await options.afterBookingUpdateHook();
    }

    const restoreResult = await client.query<{ available_seats: number }>(
      `UPDATE events
       SET available_seats = available_seats + $1,
           updated_at = statement_timestamp()
       WHERE id = $2
         AND event_date > clock_timestamp()
         AND available_seats + $1 <= total_seats
       RETURNING available_seats`,
      [lockedBooking.tickets, lockedEvent.id],
    );

    if (restoreResult.rowCount !== 1) {
      throw createHttpError('Event is no longer eligible for booking cancellation', 409);
    }

    if (options?.afterSeatRestorationHook) {
      await options.afterSeatRestorationHook();
    }

    return {
      booking: cancelResult.rows[0],
      remainingSeats: restoreResult.rows[0].available_seats,
    };
  }, 'Unable to complete booking cancellation');
}

export async function findBookingsByUserId(userId: string): Promise<BookingHistoryRecord[]> {
  const result = await query<BookingHistoryRecord>(
    `SELECT
       b.id,
       b.user_id,
       b.event_id,
       b.tickets,
       b.unit_price,
       b.total_price,
       b.status,
       b.booked_at,
       b.cancelled_at,
       b.updated_at,
       e.event_code,
       e.name AS event_name,
       e.venue AS event_venue,
       e.category AS event_category,
       e.event_date
     FROM bookings b
     INNER JOIN events e ON e.id = b.event_id
     WHERE b.user_id = $1
     ORDER BY b.booked_at DESC, b.id DESC`,
    [userId],
  );

  return result.rows;
}
