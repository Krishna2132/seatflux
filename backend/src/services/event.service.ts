import * as eventRepository from '../repositories/event.repository';
import {
  CreateEventInput,
  EventId,
  EventRecord,
  EventSearchFilters,
  PublicEvent,
  UpdateEventInput,
} from '../types/event.types';
import { validateAddSeatsInput, validateEventId } from '../validators/event.validator';

function toPublicEvent(event: EventRecord): PublicEvent {
  return {
    id: event.id,
    eventCode: event.event_code,
    name: event.name,
    description: event.description,
    venue: event.venue,
    category: event.category,
    eventDate: event.event_date.toISOString(),
    price: event.price,
    totalSeats: event.total_seats,
    availableSeats: event.available_seats,
    createdAt: event.created_at.toISOString(),
    updatedAt: event.updated_at.toISOString(),
  };
}

function createNotFoundError(): Error & { statusCode: number } {
  return Object.assign(new Error('Event not found'), { statusCode: 404 });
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

function normalizeDescription(description: string | null): string | null {
  if (description === null) {
    return null;
  }

  const trimmed = description.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function sanitizeUpdateInput(input: UpdateEventInput): UpdateEventInput {
  const sanitized: UpdateEventInput = {};

  if (input.eventCode !== undefined) {
    sanitized.eventCode = input.eventCode.trim().toUpperCase();
  }
  if (input.name !== undefined) {
    sanitized.name = input.name.trim();
  }
  if (input.description !== undefined) {
    sanitized.description = normalizeDescription(input.description);
  }
  if (input.venue !== undefined) {
    sanitized.venue = input.venue.trim();
  }
  if (input.category !== undefined) {
    sanitized.category = input.category.trim();
  }
  if (input.eventDate !== undefined) {
    sanitized.eventDate = input.eventDate;
  }
  if (input.price !== undefined) {
    sanitized.price = input.price;
  }

  return sanitized;
}

export async function createEvent(input: CreateEventInput): Promise<PublicEvent> {
  const normalizedInput: CreateEventInput = {
    eventCode: input.eventCode.trim().toUpperCase(),
    name: input.name.trim(),
    description: normalizeDescription(input.description),
    venue: input.venue.trim(),
    category: input.category.trim(),
    eventDate: input.eventDate,
    price: input.price,
    totalSeats: input.totalSeats,
  };

  try {
    const created = await eventRepository.createEvent(normalizedInput);
    return toPublicEvent(created);
  } catch (error) {
    rethrowSafeError(error, 'Unable to create event');
  }
}

export async function listUpcomingEvents(): Promise<PublicEvent[]> {
  try {
    const events = await eventRepository.listUpcomingEvents();
    return events.map(toPublicEvent);
  } catch (error) {
    rethrowSafeError(error, 'Unable to retrieve upcoming events');
  }
}

export async function searchUpcomingEvents(filters: EventSearchFilters): Promise<PublicEvent[]> {
  try {
    const events = await eventRepository.searchUpcomingEvents(filters);
    return events.map(toPublicEvent);
  } catch (error) {
    rethrowSafeError(error, 'Unable to search upcoming events');
  }
}

export async function updateEvent(id: EventId, input: UpdateEventInput): Promise<PublicEvent> {
  const sanitizedInput = sanitizeUpdateInput(input);

  try {
    const updated = await eventRepository.updateEvent(id, sanitizedInput);
    if (!updated) {
      throw createNotFoundError();
    }

    return toPublicEvent(updated);
  } catch (error) {
    rethrowSafeError(error, 'Unable to update event');
  }
}

export async function deleteEvent(id: EventId): Promise<void> {
  try {
    const deleted = await eventRepository.deleteEvent(id);
    if (!deleted) {
      throw createNotFoundError();
    }
  } catch (error) {
    rethrowSafeError(error, 'Unable to delete event');
  }
}

export async function addEventSeats(id: EventId, seats: number): Promise<PublicEvent> {
  const validatedId = validateEventId(id);
  const { seats: validatedSeats } = validateAddSeatsInput({ seats });

  try {
    const updated = await eventRepository.addEventSeats(validatedId, validatedSeats);
    if (!updated) {
      throw createNotFoundError();
    }

    return toPublicEvent(updated);
  } catch (error) {
    rethrowSafeError(error, 'Unable to add event seats');
  }
}
