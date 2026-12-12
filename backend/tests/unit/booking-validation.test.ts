import { describe, expect, it } from 'vitest';
import {
  validateBookingId,
  validateCancelBookingPayload,
  validateCreateBookingInput,
  validateEventId,
} from '../../src/validators/booking.validator';

function getErrorStatusCode(fn: () => unknown): number | undefined {
  try {
    fn();
    return undefined;
  } catch (error) {
    return (error as { statusCode?: number }).statusCode;
  }
}

describe('booking request validation', () => {
  describe('validateEventId', () => {
    it('accepts valid UUID identifiers and trims whitespace', () => {
      expect(validateEventId('  550e8400-e29b-41d4-a716-446655440000  ')).toBe(
        '550e8400-e29b-41d4-a716-446655440000',
      );
    });

    it('rejects invalid or missing event UUIDs with HTTP 400', () => {
      for (const badId of ['', '   ', 'not-a-uuid', '1234', null, undefined]) {
        expect(() => validateEventId(badId)).toThrow();
        expect(getErrorStatusCode(() => validateEventId(badId))).toBe(400);
      }
    });
  });

  describe('validateCreateBookingInput', () => {
    it('accepts single and multiple positive integer ticket quantities', () => {
      expect(validateCreateBookingInput({ tickets: 1 })).toEqual({ tickets: 1 });
      expect(validateCreateBookingInput({ tickets: 5 })).toEqual({ tickets: 5 });
      expect(validateCreateBookingInput({ tickets: 2147483647 })).toEqual({ tickets: 2147483647 });
    });

    it('rejects zero, negative, and decimal ticket quantities with HTTP 400', () => {
      for (const badQty of [0, -1, -10, 1.5, 2.01]) {
        expect(() => validateCreateBookingInput({ tickets: badQty })).toThrow();
        expect(getErrorStatusCode(() => validateCreateBookingInput({ tickets: badQty }))).toBe(400);
      }
    });

    it('rejects numeric strings, null, booleans, arrays, objects, and missing tickets', () => {
      for (const badPayload of [
        {},
        null,
        undefined,
        '2',
        { tickets: '2' },
        { tickets: null },
        { tickets: true },
        { tickets: false },
        { tickets: [2] },
        { tickets: { count: 2 } },
      ]) {
        expect(() => validateCreateBookingInput(badPayload)).toThrow();
        expect(getErrorStatusCode(() => validateCreateBookingInput(badPayload))).toBe(400);
      }
    });

    it('rejects unsupported large quantities, NaN, and Infinity', () => {
      for (const extremeQty of [2147483648, Number.MAX_SAFE_INTEGER, Number.POSITIVE_INFINITY, Number.NaN]) {
        expect(() => validateCreateBookingInput({ tickets: extremeQty })).toThrow();
        expect(getErrorStatusCode(() => validateCreateBookingInput({ tickets: extremeQty }))).toBe(400);
      }
    });

    it('rejects unexpected or server-controlled fields such as userId, pricing, or status', () => {
      for (const unsafePayload of [
        { tickets: 2, userId: '550e8400-e29b-41d4-a716-446655440000' },
        { tickets: 2, unitPrice: '10.00' },
        { tickets: 2, totalPrice: '20.00' },
        { tickets: 2, status: 'CANCELLED' },
        { tickets: 2, unexpected: 'field' },
      ]) {
        expect(() => validateCreateBookingInput(unsafePayload)).toThrow();
        expect(getErrorStatusCode(() => validateCreateBookingInput(unsafePayload))).toBe(400);
      }
    });
  });

  describe('validateBookingId', () => {
    it('accepts a valid booking UUID and trims surrounding whitespace', () => {
      expect(validateBookingId('  550e8400-e29b-41d4-a716-446655440099  ')).toBe(
        '550e8400-e29b-41d4-a716-446655440099',
      );
    });

    it('rejects empty, malformed, or non-string booking UUIDs with HTTP 400', () => {
      for (const badId of ['', '   ', 'not-a-uuid', '12345', null, undefined, 99]) {
        expect(() => validateBookingId(badId)).toThrow();
        expect(getErrorStatusCode(() => validateBookingId(badId))).toBe(400);
      }
    });
  });

  describe('validateCancelBookingPayload', () => {
    it('accepts omitted body (undefined) or an empty JSON object', () => {
      expect(() => validateCancelBookingPayload(undefined)).not.toThrow();
      expect(() => validateCancelBookingPayload({})).not.toThrow();
    });

    it('rejects unexpected body fields and non-object payloads with HTTP 400', () => {
      for (const disallowedPayload of [
        null,
        'cancel',
        123,
        true,
        ['tickets'],
        { userId: '550e8400-e29b-41d4-a716-446655440001' },
        { status: 'CANCELLED' },
        { tickets: 2 },
        { cancelledAt: '2027-01-01T00:00:00Z' },
        { eventId: '550e8400-e29b-41d4-a716-446655440002' },
        { unitPrice: '0.00' },
        { totalPrice: '0.00' },
        { seats: 2 },
        { unexpected: true },
      ]) {
        expect(() => validateCancelBookingPayload(disallowedPayload)).toThrow();
        expect(getErrorStatusCode(() => validateCancelBookingPayload(disallowedPayload))).toBe(400);
      }
    });
  });
});
