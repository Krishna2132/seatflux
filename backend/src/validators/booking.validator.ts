import { z } from 'zod';
import { CreateBookingInput } from '../types/booking.types';
export { validateEventId } from './event.validator';

const MAX_POSTGRES_INTEGER = 2_147_483_647;

export const createBookingSchema = z
  .object({
    tickets: z
      .number({
        required_error: 'Tickets quantity is required',
        invalid_type_error: 'Tickets must be an integer',
      })
      .int('Tickets must be an integer')
      .min(1, 'Tickets must be at least 1')
      .max(MAX_POSTGRES_INTEGER, `Tickets must not exceed ${MAX_POSTGRES_INTEGER}`),
  })
  .strict();

export function validateCreateBookingInput(payload: unknown): CreateBookingInput {
  const result = createBookingSchema.safeParse(payload);
  if (!result.success) {
    const message = result.error.issues[0]?.message ?? 'Invalid booking request payload';
    throw Object.assign(new Error(message), { statusCode: 400 });
  }

  return result.data;
}
