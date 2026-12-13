import { z } from 'zod';
import { BookingId, CreateBookingInput } from '../types/booking.types';
export { validateEventId } from './event.validator';

const MAX_POSTGRES_INTEGER = 2_147_483_647;

function parseWithBadRequest<T>(
  schema: z.ZodType<T>,
  payload: unknown,
  fallbackMessage: string,
): T {
  const result = schema.safeParse(payload);
  if (!result.success) {
    const message = result.error.issues[0]?.message ?? fallbackMessage;
    throw Object.assign(new Error(message), { statusCode: 400 });
  }

  return result.data;
}

export const createBookingSchema = z
  .object({
    tickets: z
      .number({
        error: ({ input }) => input === undefined ? 'Tickets quantity is required' : 'Tickets must be an integer',
      })
      .int('Tickets must be an integer')
      .min(1, 'Tickets must be at least 1')
      .max(MAX_POSTGRES_INTEGER, `Tickets must not exceed ${MAX_POSTGRES_INTEGER}`),
  })
  .strict();

export const bookingIdSchema = z
  .string({
    error: ({ input }) => input === undefined ? 'Booking ID is required' : 'Booking ID must be a string',
  })
  .trim()
  .pipe(z.guid('Invalid booking ID'));

export const cancelBookingBodySchema = z.object({}).strict();

export function validateCreateBookingInput(payload: unknown): CreateBookingInput {
  return parseWithBadRequest(createBookingSchema, payload, 'Invalid booking request payload');
}

export function validateBookingId(id: unknown): BookingId {
  return parseWithBadRequest(bookingIdSchema, id, 'Invalid booking ID');
}

export function validateCancelBookingPayload(payload: unknown): void {
  if (payload === undefined) {
    return;
  }

  parseWithBadRequest(
    cancelBookingBodySchema,
    payload,
    'Booking cancellation does not accept request parameters',
  );
}
