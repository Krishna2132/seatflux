import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cancelBooking as cancelBookingRepo,
  createBooking as createBookingRepo,
  findBookingsByUserId as findBookingsByUserIdRepo,
} from '../../src/repositories/booking.repository';
import {
  bookEventTickets,
  cancelBooking,
  getUserBookings,
} from '../../src/services/booking.service';
import { BookingHistoryRecord, BookingRecord } from '../../src/types/booking.types';

vi.mock('../../src/repositories/booking.repository', () => ({
  cancelBooking: vi.fn(),
  createBooking: vi.fn(),
  findBookingsByUserId: vi.fn(),
}));

const USER_ID = '550e8400-e29b-41d4-a716-446655440001';
const EVENT_ID = '550e8400-e29b-41d4-a716-446655440002';
const BOOKING_ID = '550e8400-e29b-41d4-a716-446655440003';

function buildBookingRecord(overrides: Partial<BookingRecord> = {}): BookingRecord {
  return {
    id: BOOKING_ID,
    user_id: USER_ID,
    event_id: EVENT_ID,
    tickets: 2,
    unit_price: '499.99',
    total_price: '999.98',
    status: 'CONFIRMED',
    booked_at: new Date('2027-01-10T10:00:00.000Z'),
    cancelled_at: null,
    updated_at: new Date('2027-01-10T10:00:00.000Z'),
    ...overrides,
  };
}

function buildHistoryRecord(
  overrides: Partial<BookingHistoryRecord> = {},
): BookingHistoryRecord {
  return {
    ...buildBookingRecord(),
    event_code: 'EVT-2027-001',
    event_name: 'Technology Summit',
    event_venue: 'Mumbai Convention Centre',
    event_category: 'Conference',
    event_date: new Date('2027-03-15T04:30:00.000Z'),
    ...overrides,
  };
}

describe('booking service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('bookEventTickets', () => {
    it('forwards authenticated userId and tickets to repository and maps PublicBooking DTO', async () => {
      vi.mocked(createBookingRepo).mockResolvedValueOnce({
        booking: buildBookingRecord(),
        remainingSeats: 98,
      });

      const booking = await bookEventTickets(USER_ID, EVENT_ID, { tickets: 2 });

      expect(createBookingRepo).toHaveBeenCalledWith({
        userId: USER_ID,
        eventId: EVENT_ID,
        tickets: 2,
      });
      expect(booking).toEqual({
        id: BOOKING_ID,
        eventId: EVENT_ID,
        tickets: 2,
        unitPrice: '499.99',
        totalPrice: '999.98',
        status: 'CONFIRMED',
        bookedAt: '2027-01-10T10:00:00.000Z',
      });
    });

    it('rejects non-positive or non-integer ticket counts before hitting repository', async () => {
      await expect(bookEventTickets(USER_ID, EVENT_ID, { tickets: 0 })).rejects.toMatchObject({
        statusCode: 400,
      });
      await expect(bookEventTickets(USER_ID, EVENT_ID, { tickets: -3 })).rejects.toMatchObject({
        statusCode: 400,
      });
      await expect(bookEventTickets(USER_ID, EVENT_ID, { tickets: 1.5 })).rejects.toMatchObject({
        statusCode: 400,
      });

      expect(createBookingRepo).not.toHaveBeenCalled();
    });

    it('propagates 404 missing event, 409 insufficient seats, and 409 started event errors', async () => {
      vi.mocked(createBookingRepo).mockRejectedValueOnce(
        Object.assign(new Error('Event not found'), { statusCode: 404 }),
      );
      await expect(bookEventTickets(USER_ID, EVENT_ID, { tickets: 1 })).rejects.toMatchObject({
        statusCode: 404,
        message: 'Event not found',
      });

      vi.mocked(createBookingRepo).mockRejectedValueOnce(
        Object.assign(new Error('Insufficient available seats for this event'), { statusCode: 409 }),
      );
      await expect(bookEventTickets(USER_ID, EVENT_ID, { tickets: 10 })).rejects.toMatchObject({
        statusCode: 409,
        message: 'Insufficient available seats for this event',
      });

      vi.mocked(createBookingRepo).mockRejectedValueOnce(
        Object.assign(new Error('Event has already started or passed'), { statusCode: 409 }),
      );
      await expect(bookEventTickets(USER_ID, EVENT_ID, { tickets: 1 })).rejects.toMatchObject({
        statusCode: 409,
        message: 'Event has already started or passed',
      });
    });

    it('sanitizes unexpected repository errors without exposing internals', async () => {
      vi.mocked(createBookingRepo).mockRejectedValueOnce(
        new Error('postgresql://user:password@localhost/seatflux_db syntax error'),
      );

      await expect(bookEventTickets(USER_ID, EVENT_ID, { tickets: 1 })).rejects.toThrow(
        'Unable to complete ticket booking',
      );
    });
  });

  describe('getUserBookings', () => {
    it('maps confirmed and cancelled bookings with preserved historical prices and event summary', async () => {
      const confirmed = buildHistoryRecord();
      const cancelled = buildHistoryRecord({
        id: '550e8400-e29b-41d4-a716-446655440004',
        tickets: 3,
        unit_price: '125.00',
        total_price: '375.00',
        status: 'CANCELLED',
        booked_at: new Date('2027-01-05T08:00:00.000Z'),
        cancelled_at: new Date('2027-01-06T09:30:00.000Z'),
      });
      vi.mocked(findBookingsByUserIdRepo).mockResolvedValueOnce([confirmed, cancelled]);

      const history = await getUserBookings(USER_ID);

      expect(findBookingsByUserIdRepo).toHaveBeenCalledWith(USER_ID);
      expect(history).toEqual([
        {
          id: confirmed.id,
          eventId: EVENT_ID,
          tickets: 2,
          unitPrice: '499.99',
          totalPrice: '999.98',
          status: 'CONFIRMED',
          bookedAt: '2027-01-10T10:00:00.000Z',
          cancelledAt: null,
          event: {
            id: EVENT_ID,
            eventCode: 'EVT-2027-001',
            name: 'Technology Summit',
            venue: 'Mumbai Convention Centre',
            category: 'Conference',
            eventDate: '2027-03-15T04:30:00.000Z',
          },
        },
        {
          id: cancelled.id,
          eventId: EVENT_ID,
          tickets: 3,
          unitPrice: '125.00',
          totalPrice: '375.00',
          status: 'CANCELLED',
          bookedAt: '2027-01-05T08:00:00.000Z',
          cancelledAt: '2027-01-06T09:30:00.000Z',
          event: {
            id: EVENT_ID,
            eventCode: 'EVT-2027-001',
            name: 'Technology Summit',
            venue: 'Mumbai Convention Centre',
            category: 'Conference',
            eventDate: '2027-03-15T04:30:00.000Z',
          },
        },
      ]);
    });

    it('returns an empty array when the user has no bookings and masks unexpected errors', async () => {
      vi.mocked(findBookingsByUserIdRepo).mockResolvedValueOnce([]);
      await expect(getUserBookings(USER_ID)).resolves.toEqual([]);

      vi.mocked(findBookingsByUserIdRepo).mockRejectedValueOnce(new Error('raw pg crash'));
      await expect(getUserBookings(USER_ID)).rejects.toThrow('Unable to retrieve booking history');
    });
  });

  describe('cancelBooking', () => {
    it('forwards authenticated userId and bookingId to repository and maps CancelledBooking DTO', async () => {
      const cancelledRecord = buildBookingRecord({
        status: 'CANCELLED',
        cancelled_at: new Date('2027-01-11T15:30:00.000Z'),
        updated_at: new Date('2027-01-11T15:30:00.000Z'),
      });
      vi.mocked(cancelBookingRepo).mockResolvedValueOnce({
        booking: cancelledRecord,
        remainingSeats: 100,
      });

      const result = await cancelBooking(USER_ID, BOOKING_ID);

      expect(cancelBookingRepo).toHaveBeenCalledWith({
        bookingId: BOOKING_ID,
        userId: USER_ID,
      });
      expect(result).toEqual({
        id: BOOKING_ID,
        eventId: EVENT_ID,
        tickets: 2,
        unitPrice: '499.99',
        totalPrice: '999.98',
        status: 'CANCELLED',
        bookedAt: '2027-01-10T10:00:00.000Z',
        cancelledAt: '2027-01-11T15:30:00.000Z',
      });
    });

    it('rejects invalid booking identifiers with HTTP 400 before calling repository', async () => {
      await expect(cancelBooking(USER_ID, '')).rejects.toMatchObject({ statusCode: 400 });
      await expect(cancelBooking(USER_ID, 'not-a-uuid')).rejects.toMatchObject({
        statusCode: 400,
      });

      expect(cancelBookingRepo).not.toHaveBeenCalled();
    });

    it('propagates 403 ownership, 404 missing, and 409 duplicate/started errors and masks unexpected errors', async () => {
      vi.mocked(cancelBookingRepo).mockRejectedValueOnce(
        Object.assign(new Error('You are not authorized to cancel this booking'), {
          statusCode: 403,
        }),
      );
      await expect(cancelBooking(USER_ID, BOOKING_ID)).rejects.toMatchObject({ statusCode: 403 });

      vi.mocked(cancelBookingRepo).mockRejectedValueOnce(
        Object.assign(new Error('Booking not found'), { statusCode: 404 }),
      );
      await expect(cancelBooking(USER_ID, BOOKING_ID)).rejects.toMatchObject({ statusCode: 404 });

      vi.mocked(cancelBookingRepo).mockRejectedValueOnce(
        Object.assign(new Error('Booking has already been cancelled'), { statusCode: 409 }),
      );
      await expect(cancelBooking(USER_ID, BOOKING_ID)).rejects.toMatchObject({ statusCode: 409 });

      vi.mocked(cancelBookingRepo).mockRejectedValueOnce(
        Object.assign(
          new Error('Cannot cancel booking because the event has already started or passed'),
          { statusCode: 409 },
        ),
      );
      await expect(cancelBooking(USER_ID, BOOKING_ID)).rejects.toMatchObject({ statusCode: 409 });

      vi.mocked(cancelBookingRepo).mockRejectedValueOnce(
        new Error('postgresql://secret@localhost:5432/seatflux_db lock timeout'),
      );
      await expect(cancelBooking(USER_ID, BOOKING_ID)).rejects.toThrow(
        'Unable to cancel booking',
      );
    });
  });
});
