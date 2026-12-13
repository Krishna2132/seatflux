import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  validateAddSeatsInput,
  validateCreateEventInput,
  validateEventId,
  validateEventSearchFilters,
  validateUpdateEventInput,
} from '../../src/validators/event.validator';

const FIXED_NOW = new Date('2027-01-10T12:00:00.000Z');

function getErrorStatusCode(fn: () => unknown): number | undefined {
  try {
    fn();
    return undefined;
  } catch (error) {
    return (error as { statusCode?: number }).statusCode;
  }
}

describe('event request and search validation', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  describe('validateEventId', () => {
    it('accepts a valid UUID and trims surrounding whitespace', () => {
      const id = '  550e8400-e29b-41d4-a716-446655440000  ';
      expect(validateEventId(id)).toBe('550e8400-e29b-41d4-a716-446655440000');
    });

    it('rejects empty or invalid UUID strings with HTTP 400', () => {
      for (const badId of ['', '   ', 'not-a-uuid', '12345', null, 42]) {
        expect(() => validateEventId(badId)).toThrow();
        expect(getErrorStatusCode(() => validateEventId(badId))).toBe(400);
      }
    });
  });

  describe('validateCreateEventInput', () => {
    it('accepts a valid event payload, normalizes fields, and preserves exact numeric pricing', () => {
      vi.useFakeTimers();
      vi.setSystemTime(FIXED_NOW);

      const result = validateCreateEventInput({
        eventCode: '  evt-2027-001  ',
        name: '  Technology Summit  ',
        description: '  A developer conference  ',
        venue: '  Mumbai Convention Centre  ',
        category: '  Conference  ',
        eventDate: '2027-03-15T10:00:00+05:30',
        price: 499,
        totalSeats: 100,
      });

      expect(result).toEqual({
        eventCode: 'EVT-2027-001',
        name: 'Technology Summit',
        description: 'A developer conference',
        venue: 'Mumbai Convention Centre',
        category: 'Conference',
        eventDate: new Date('2027-03-15T04:30:00.000Z'),
        price: '499.00',
        totalSeats: 100,
      });
    });

    it('accepts zero-price events and omits optional description as null', () => {
      vi.useFakeTimers();
      vi.setSystemTime(FIXED_NOW);

      const result = validateCreateEventInput({
        eventCode: 'EVT-FREE-01',
        name: 'Community Meetup',
        venue: 'City Hub',
        category: 'Workshop',
        eventDate: '2027-02-01T18:00:00Z',
        price: '0.00',
        totalSeats: 50,
      });

      expect(result.description).toBeNull();
      expect(result.price).toBe('0.00');
    });

    it('rejects missing required fields and blank eventCode, name, venue, or category', () => {
      vi.useFakeTimers();
      vi.setSystemTime(FIXED_NOW);

      const base = {
        eventCode: 'EVT-2027-002',
        name: 'Valid Name',
        venue: 'Valid Venue',
        category: 'Concert',
        eventDate: '2027-05-01T10:00:00Z',
        price: 100,
        totalSeats: 25,
      };

      expect(getErrorStatusCode(() => validateCreateEventInput({}))).toBe(400);

      for (const requiredKey of ['eventCode', 'name', 'venue', 'category', 'eventDate', 'price', 'totalSeats'] as const) {
        const missingPayload: Record<string, unknown> = { ...base };
        delete missingPayload[requiredKey];
        expect(() => validateCreateEventInput(missingPayload)).toThrow();
      }

      for (const stringKey of ['eventCode', 'name', 'venue', 'category'] as const) {
        expect(() => validateCreateEventInput({ ...base, [stringKey]: '   ' })).toThrow();
      }
    });

    it('rejects invalid dates, timezone-less timestamps, and past event dates', () => {
      vi.useFakeTimers();
      vi.setSystemTime(FIXED_NOW);

      const base = {
        eventCode: 'EVT-2027-003',
        name: 'Date Validation Event',
        venue: 'Main Hall',
        category: 'Concert',
        price: 50,
        totalSeats: 20,
      };

      for (const badDate of [
        'not-a-date',
        '2027-02-30T10:00:00Z',
        '2027-03-15T10:00:00',
        '2027-03-15',
        '2027-01-10T11:59:59Z',
        '2027-01-10T12:00:00Z',
      ]) {
        expect(() => validateCreateEventInput({ ...base, eventDate: badDate })).toThrow();
        expect(getErrorStatusCode(() => validateCreateEventInput({ ...base, eventDate: badDate }))).toBe(400);
      }
    });

    it('rejects negative prices, invalid decimal precision, non-finite values, and NUMERIC overflow', () => {
      vi.useFakeTimers();
      vi.setSystemTime(FIXED_NOW);

      const base = {
        eventCode: 'EVT-2027-004',
        name: 'Price Validation Event',
        venue: 'Main Hall',
        category: 'Concert',
        eventDate: '2027-06-01T10:00:00Z',
        totalSeats: 20,
      };

      for (const badPrice of [
        -1,
        '-0.01',
        '12.345',
        12.345,
        Number.NaN,
        Number.POSITIVE_INFINITY,
        'abc',
        '100000000.00',
        100000000,
      ]) {
        expect(() => validateCreateEventInput({ ...base, price: badPrice })).toThrow();
      }
    });

    it('rejects zero, negative, fractional, and non-numeric seat capacities', () => {
      vi.useFakeTimers();
      vi.setSystemTime(FIXED_NOW);

      const base = {
        eventCode: 'EVT-2027-005',
        name: 'Seat Validation Event',
        venue: 'Main Hall',
        category: 'Concert',
        eventDate: '2027-06-01T10:00:00Z',
        price: 99.5,
      };

      for (const badSeats of [0, -10, 10.5, '100', Number.NaN, 2147483648]) {
        expect(() => validateCreateEventInput({ ...base, totalSeats: badSeats })).toThrow();
      }
    });

    it('rejects unknown or database-managed request fields on creation', () => {
      vi.useFakeTimers();
      vi.setSystemTime(FIXED_NOW);

      const validPayload = {
        eventCode: 'EVT-2027-006',
        name: 'Strict Event',
        venue: 'Main Hall',
        category: 'Concert',
        eventDate: '2027-06-01T10:00:00Z',
        price: 100,
        totalSeats: 40,
      };

      expect(() =>
        validateCreateEventInput({ ...validPayload, availableSeats: 40 }),
      ).toThrow();
      expect(() =>
        validateCreateEventInput({ ...validPayload, id: '550e8400-e29b-41d4-a716-446655440000' }),
      ).toThrow();
      expect(() =>
        validateCreateEventInput({ ...validPayload, unexpected: true }),
      ).toThrow();
    });
  });

  describe('validateUpdateEventInput', () => {
    it('accepts valid partial metadata updates and normalizes values', () => {
      vi.useFakeTimers();
      vi.setSystemTime(FIXED_NOW);

      const updated = validateUpdateEventInput({
        eventCode: '  evt-2027-upd  ',
        name: '  Updated Summit  ',
        description: null,
        price: '129.5',
        eventDate: '2027-08-15T14:00:00Z',
      });

      expect(updated).toEqual({
        eventCode: 'EVT-2027-UPD',
        name: 'Updated Summit',
        description: null,
        price: '129.50',
        eventDate: new Date('2027-08-15T14:00:00.000Z'),
      });
    });

    it('rejects empty updates and attempts to directly modify seat inventory or unknown fields', () => {
      expect(() => validateUpdateEventInput({})).toThrow();
      expect(getErrorStatusCode(() => validateUpdateEventInput({}))).toBe(400);

      for (const disallowedPayload of [
        { totalSeats: 200 },
        { availableSeats: 150 },
        { createdAt: '2027-01-01T00:00:00Z' },
        { unknownField: 'value' },
      ]) {
        expect(() => validateUpdateEventInput(disallowedPayload)).toThrow();
        expect(getErrorStatusCode(() => validateUpdateEventInput(disallowedPayload))).toBe(400);
      }
    });
  });

  describe('validateEventSearchFilters', () => {
    it('accepts an empty query as no filters', () => {
      expect(validateEventSearchFilters({})).toEqual({});
    });

    it('accepts valid individual and combined search filters with inclusive boundary values', () => {
      const filters = validateEventSearchFilters({
        name: '  technology  ',
        venue: '  mumbai  ',
        category: '  Conference  ',
        startDate: '2027-03-01T00:00:00Z',
        endDate: '2027-03-31T23:59:59Z',
        minPrice: '100',
        maxPrice: '1000.50',
      });

      expect(filters).toEqual({
        name: 'technology',
        venue: 'mumbai',
        category: 'Conference',
        startDate: new Date('2027-03-01T00:00:00.000Z'),
        endDate: new Date('2027-03-31T23:59:59.000Z'),
        minPrice: '100.00',
        maxPrice: '1000.50',
      });

      const equalBounds = validateEventSearchFilters({
        startDate: '2027-03-15T10:00:00Z',
        endDate: '2027-03-15T10:00:00Z',
        minPrice: '250.00',
        maxPrice: '250.00',
      });

      expect(equalBounds.minPrice).toBe('250.00');
      expect(equalBounds.maxPrice).toBe('250.00');
    });

    it('rejects reversed price ranges, reversed date ranges, and malformed query parameters', () => {
      for (const invalidQuery of [
        { minPrice: '500', maxPrice: '100' },
        { minPrice: '-10' },
        { maxPrice: '99.999' },
        { minPrice: 'not-a-number' },
        { startDate: '2027-04-01T00:00:00Z', endDate: '2027-03-01T00:00:00Z' },
        { startDate: '2027-03-15T10:00:00' },
        { endDate: 'invalid-date' },
        { unsupportedFilter: 'abc' },
        { category: ['Music', 'Sports'] },
        { name: '   ' },
      ]) {
        expect(() => validateEventSearchFilters(invalidQuery)).toThrow();
        expect(getErrorStatusCode(() => validateEventSearchFilters(invalidQuery))).toBe(400);
      }
    });
  });

  describe('validateAddSeatsInput', () => {
    it('accepts valid positive integer seat additions up to PostgreSQL INTEGER max', () => {
      expect(validateAddSeatsInput({ seats: 1 })).toEqual({ seats: 1 });
      expect(validateAddSeatsInput({ seats: 50 })).toEqual({ seats: 50 });
      expect(validateAddSeatsInput({ seats: 2147483647 })).toEqual({ seats: 2147483647 });
    });

    it('rejects zero, negative, decimal, non-numeric, out-of-range, and non-object inputs with HTTP 400', () => {
      for (const badPayload of [
        {},
        null,
        undefined,
        '50',
        ['50'],
        { seats: 0 },
        { seats: -10 },
        { seats: 12.5 },
        { seats: '50' },
        { seats: null },
        { seats: true },
        { seats: false },
        { seats: [50] },
        { seats: { count: 50 } },
        { seats: 2147483648 },
        { seats: Number.MAX_SAFE_INTEGER },
        { seats: Number.NaN },
        { seats: Number.POSITIVE_INFINITY },
        { seats: 50, totalSeats: 150 },
        { seats: 50, availableSeats: 150 },
        { seats: 50, unexpected: true },
      ]) {
        expect(() => validateAddSeatsInput(badPayload)).toThrow();
        expect(getErrorStatusCode(() => validateAddSeatsInput(badPayload))).toBe(400);
      }
    });
  });
});
