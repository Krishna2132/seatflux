import * as bookingRepository from '../repositories/booking.repository';
import {
  BookingHistoryItem,
  BookingHistoryRecord,
  BookingRecord,
  CreateBookingInput,
  PublicBooking,
} from '../types/booking.types';
import { EventId } from '../types/event.types';

function toPublicBooking(booking: BookingRecord): PublicBooking {
  return {
    id: booking.id,
    eventId: booking.event_id,
    tickets: booking.tickets,
    unitPrice: booking.unit_price,
    totalPrice: booking.total_price,
    status: booking.status,
    bookedAt: booking.booked_at.toISOString(),
  };
}

function toBookingHistoryItem(record: BookingHistoryRecord): BookingHistoryItem {
  return {
    ...toPublicBooking(record),
    cancelledAt: record.cancelled_at ? record.cancelled_at.toISOString() : null,
    event: {
      id: record.event_id,
      eventCode: record.event_code,
      name: record.event_name,
      venue: record.event_venue,
      category: record.event_category,
      eventDate: record.event_date.toISOString(),
    },
  };
}

function hasClientStatusCode(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }

  const statusCode = (error as { statusCode?: unknown }).statusCode;
  return typeof statusCode === 'number' && statusCode >= 400 && statusCode < 500;
}

function rethrowSafeError(error: unknown, fallbackMessage: string): never {
  if (hasClientStatusCode(error)) {
    throw error;
  }

  throw new Error(fallbackMessage);
}

export async function bookEventTickets(
  userId: string,
  eventId: EventId,
  input: CreateBookingInput,
): Promise<PublicBooking> {
  if (!Number.isInteger(input.tickets) || input.tickets < 1) {
    throw Object.assign(new Error('Tickets must be a positive integer'), { statusCode: 400 });
  }

  try {
    const result = await bookingRepository.createBooking({
      userId,
      eventId,
      tickets: input.tickets,
    });

    return toPublicBooking(result.booking);
  } catch (error) {
    rethrowSafeError(error, 'Unable to complete ticket booking');
  }
}

export async function getUserBookings(userId: string): Promise<BookingHistoryItem[]> {
  try {
    const records = await bookingRepository.findBookingsByUserId(userId);
    return records.map(toBookingHistoryItem);
  } catch (error) {
    rethrowSafeError(error, 'Unable to retrieve booking history');
  }
}
