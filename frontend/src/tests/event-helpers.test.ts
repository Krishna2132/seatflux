import { describe, expect, it } from 'vitest';
import { BookingHistoryItem } from '../types/booking.types';
import { PublicEvent } from '../types/event.types';
import {
  buildSearchQueryParams,
  calculateBookingTotal,
  isBookingCancellable,
  isEventBookable,
} from '../utils/event-helpers';

const baseEvent: PublicEvent = {
  id: 'evt-1',
  eventCode: 'EVT-2027-001',
  name: 'Tech Summit',
  description: 'Annual conference',
  venue: 'Mumbai Hall',
  category: 'Conference',
  eventDate: '2027-06-01T10:00:00.000Z',
  price: '499.99',
  totalSeats: 100,
  availableSeats: 25,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

describe('event-helpers', () => {
  it('calculates exact decimal booking totals without floating-point drift', () => {
    expect(calculateBookingTotal('499.99', 3)).toBe('1499.97');
    expect(calculateBookingTotal('0.00', 5)).toBe('0.00');
    expect(calculateBookingTotal('100.50', 0)).toBe('0.00');
  });

  it('determines event bookability from start time and available seats', () => {
    const beforeStart = new Date('2027-05-01T10:00:00.000Z').getTime();
    const afterStart = new Date('2027-06-01T10:00:00.000Z').getTime();

    expect(isEventBookable(baseEvent, beforeStart)).toBe(true);
    expect(isEventBookable({ ...baseEvent, availableSeats: 0 }, beforeStart)).toBe(false);
    expect(isEventBookable(baseEvent, afterStart)).toBe(false);
  });

  it('determines booking cancellability from CONFIRMED status and future event start', () => {
    const beforeStart = new Date('2027-05-01T10:00:00.000Z').getTime();
    const afterStart = new Date('2027-06-02T10:00:00.000Z').getTime();

    const booking: BookingHistoryItem = {
      id: 'bk-1',
      eventId: 'evt-1',
      tickets: 2,
      unitPrice: '499.99',
      totalPrice: '999.98',
      status: 'CONFIRMED',
      bookedAt: '2026-12-10T10:00:00.000Z',
      cancelledAt: null,
      event: {
        id: 'evt-1',
        eventCode: 'EVT-2027-001',
        name: 'Tech Summit',
        venue: 'Mumbai Hall',
        category: 'Conference',
        eventDate: '2027-06-01T10:00:00.000Z',
      },
    };

    expect(isBookingCancellable(booking, beforeStart)).toBe(true);
    expect(isBookingCancellable(booking, afterStart)).toBe(false);
    expect(isBookingCancellable({ ...booking, status: 'CANCELLED' }, beforeStart)).toBe(false);
  });

  it('serializes non-empty search filters into URLSearchParams', () => {
    const params = buildSearchQueryParams({
      name: '  summit ',
      venue: '',
      category: 'Conference',
      minPrice: '100',
    });

    expect(params.get('name')).toBe('summit');
    expect(params.has('venue')).toBe(false);
    expect(params.get('category')).toBe('Conference');
    expect(params.get('minPrice')).toBe('100');
  });
});
