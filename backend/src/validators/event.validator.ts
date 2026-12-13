import { z } from 'zod';
import {
  CreateEventInput,
  EventId,
  EventSearchFilters,
  UpdateEventInput,
} from '../types/event.types';

const MAX_POSTGRES_INTEGER = 2_147_483_647;
const MAX_NUMERIC_INTEGER_DIGITS = 8;
const DECIMAL_PRICE_REGEX = /^\d+(?:\.\d{1,2})?$/;
const ISO_TIMESTAMP_TZ_REGEX =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/i;

function badRequest(message: string): Error {
  return Object.assign(new Error(message), { statusCode: 400 });
}

function parseWithBadRequest<TOutput, TInput>(
  schema: z.ZodType<TOutput, z.ZodTypeDef, TInput>,
  payload: unknown,
): TOutput {
  const result = schema.safeParse(payload);
  if (!result.success) {
    const message = result.error.issues[0]?.message ?? 'Invalid request payload';
    throw badRequest(message);
  }

  return result.data;
}

function requiredTrimmedString(fieldLabel: string, maxLength: number) {
  return z
    .string({
      required_error: `${fieldLabel} is required`,
      invalid_type_error: `${fieldLabel} must be a string`,
    })
    .trim()
    .min(1, `${fieldLabel} is required`)
    .max(maxLength, `${fieldLabel} must not exceed ${maxLength} characters`);
}

function normalizeDescription(value: string | null | undefined): string | null | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value === null) {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseIsoTimestampWithTimezone(value: string): Date | null {
  const trimmed = value.trim();
  const match = ISO_TIMESTAMP_TZ_REGEX.exec(trimmed);
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);

  const calendarCheck = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  if (
    calendarCheck.getUTCFullYear() !== year ||
    calendarCheck.getUTCMonth() !== month - 1 ||
    calendarCheck.getUTCDate() !== day ||
    calendarCheck.getUTCHours() !== hour ||
    calendarCheck.getUTCMinutes() !== minute ||
    calendarCheck.getUTCSeconds() !== second
  ) {
    return null;
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  return parsed;
}

function isoDateSchema(fieldLabel: string, requireFuture: boolean) {
  return z
    .string({
      required_error: `${fieldLabel} is required`,
      invalid_type_error: `${fieldLabel} must be an ISO 8601 timestamp string`,
    })
    .transform((value, ctx) => {
      const parsed = parseIsoTimestampWithTimezone(value);
      if (!parsed) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${fieldLabel} must be a valid ISO 8601 timestamp with an explicit timezone`,
        });
        return z.NEVER;
      }

      if (requireFuture && parsed.getTime() <= Date.now()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${fieldLabel} must be in the future`,
        });
        return z.NEVER;
      }

      return parsed;
    });
}

function normalizeNumericPrice(value: string | number): string | null {
  let raw: string;
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) {
      return null;
    }
    raw = String(value);
  } else {
    raw = value.trim();
  }

  if (!DECIMAL_PRICE_REGEX.test(raw)) {
    return null;
  }

  const [wholePartRaw, fractionPartRaw = ''] = raw.split('.');
  const wholePart = wholePartRaw.replace(/^0+(?=\d)/, '');
  if (wholePart.length > MAX_NUMERIC_INTEGER_DIGITS) {
    return null;
  }

  return `${wholePart}.${fractionPartRaw.padEnd(2, '0')}`;
}

function numericPriceSchema(fieldLabel: string) {
  return z
    .union([z.string(), z.number()], {
      errorMap: () => ({
        message: `${fieldLabel} must be a non-negative monetary amount with at most 2 decimal places`,
      }),
    })
    .transform((value, ctx) => {
    const normalized = normalizeNumericPrice(value);
    if (!normalized) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${fieldLabel} must be a non-negative monetary amount with at most 2 decimal places`,
      });
      return z.NEVER;
    }

    return normalized;
  });
}

function priceToCents(price: string): bigint {
  const [wholePart, fractionPart] = price.split('.');
  return BigInt(wholePart) * 100n + BigInt(fractionPart);
}

const eventIdSchema = z
  .string({
    required_error: 'Event ID is required',
    invalid_type_error: 'Event ID must be a string',
  })
  .trim()
  .uuid('Invalid event ID');

const eventCodeSchema = requiredTrimmedString('Event code', 50).transform((value) =>
  value.toUpperCase(),
);

function positiveIntegerSchema(fieldLabel: string) {
  return z
    .number({
      required_error: `${fieldLabel} is required`,
      invalid_type_error: `${fieldLabel} must be an integer`,
    })
    .int(`${fieldLabel} must be an integer`)
    .min(1, `${fieldLabel} must be at least 1`)
    .max(MAX_POSTGRES_INTEGER, `${fieldLabel} must not exceed ${MAX_POSTGRES_INTEGER}`);
}

const descriptionSchema = z
  .string({ invalid_type_error: 'Description must be a string' })
  .trim()
  .max(5000, 'Description must not exceed 5000 characters')
  .nullable()
  .optional()
  .transform((value) => normalizeDescription(value));

export const createEventSchema = z
  .object({
    eventCode: eventCodeSchema,
    name: requiredTrimmedString('Event name', 200),
    description: descriptionSchema,
    venue: requiredTrimmedString('Venue', 200),
    category: requiredTrimmedString('Category', 80),
    eventDate: isoDateSchema('Event date', true),
    price: numericPriceSchema('Price'),
    totalSeats: positiveIntegerSchema('Total seats'),
  })
  .strict();

export const updateEventSchema = z
  .object({
    eventCode: eventCodeSchema.optional(),
    name: requiredTrimmedString('Event name', 200).optional(),
    description: descriptionSchema,
    venue: requiredTrimmedString('Venue', 200).optional(),
    category: requiredTrimmedString('Category', 80).optional(),
    eventDate: isoDateSchema('Event date', true).optional(),
    price: numericPriceSchema('Price').optional(),
  })
  .strict()
  .refine(
    (data) => Object.values(data).some((value) => value !== undefined),
    'At least one updatable event field must be provided',
  );

export const searchEventsQuerySchema = z
  .object({
    name: requiredTrimmedString('Name filter', 200).optional(),
    venue: requiredTrimmedString('Venue filter', 200).optional(),
    category: requiredTrimmedString('Category filter', 80).optional(),
    startDate: isoDateSchema('Start date', false).optional(),
    endDate: isoDateSchema('End date', false).optional(),
    minPrice: numericPriceSchema('Minimum price').optional(),
    maxPrice: numericPriceSchema('Maximum price').optional(),
  })
  .strict()
  .superRefine((filters, ctx) => {
    if (
      filters.startDate &&
      filters.endDate &&
      filters.startDate.getTime() > filters.endDate.getTime()
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'startDate must not be later than endDate',
      });
    }

    if (
      filters.minPrice !== undefined &&
      filters.maxPrice !== undefined &&
      priceToCents(filters.minPrice) > priceToCents(filters.maxPrice)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'minPrice must not be greater than maxPrice',
      });
    }
  });

function stripUndefinedEntries<T extends object>(record: T): Partial<T> {
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (value !== undefined) {
      cleaned[key] = value;
    }
  }
  return cleaned as Partial<T>;
}

export function validateEventId(id: unknown): EventId {
  return parseWithBadRequest(eventIdSchema, id);
}

export function validateCreateEventInput(payload: unknown): CreateEventInput {
  const parsed = parseWithBadRequest(createEventSchema, payload);
  return {
    eventCode: parsed.eventCode,
    name: parsed.name,
    description: parsed.description ?? null,
    venue: parsed.venue,
    category: parsed.category,
    eventDate: parsed.eventDate,
    price: parsed.price,
    totalSeats: parsed.totalSeats,
  };
}

export function validateUpdateEventInput(payload: unknown): UpdateEventInput {
  const parsed = parseWithBadRequest(updateEventSchema, payload);
  return stripUndefinedEntries(parsed) as UpdateEventInput;
}

export const addSeatsSchema = z
  .object({
    seats: positiveIntegerSchema('Seats'),
  })
  .strict();

export function validateEventSearchFilters(queryParams: unknown): EventSearchFilters {
  const parsed = parseWithBadRequest(searchEventsQuerySchema, queryParams);
  return stripUndefinedEntries(parsed) as EventSearchFilters;
}

export function validateAddSeatsInput(payload: unknown): { seats: number } {
  return parseWithBadRequest(addSeatsSchema, payload);
}
