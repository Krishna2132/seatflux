import { apiRequest } from './client';
import {
  AddSeatsPayload,
  CreateEventPayload,
  EventSearchFilters,
  PublicEvent,
  UpdateEventPayload,
} from '../types/event.types';
import { buildSearchQueryParams } from '../utils/event-helpers';

export async function listUpcomingEvents(
  token: string,
  signal?: AbortSignal,
): Promise<PublicEvent[]> {
  const data = await apiRequest<{ events: PublicEvent[] }>('/events', { token, signal });
  return data.events;
}

export async function searchEvents(
  token: string,
  filters: EventSearchFilters,
  signal?: AbortSignal,
): Promise<PublicEvent[]> {
  const params = buildSearchQueryParams(filters);
  const query = params.toString();
  const path = query ? `/events/search?${query}` : '/events/search';
  const data = await apiRequest<{ events: PublicEvent[] }>(path, { token, signal });
  return data.events;
}

export async function createEvent(
  token: string,
  payload: CreateEventPayload,
): Promise<PublicEvent> {
  const data = await apiRequest<{ event: PublicEvent }>('/events', {
    method: 'POST',
    token,
    body: payload,
  });
  return data.event;
}

export async function updateEvent(
  token: string,
  id: string,
  payload: UpdateEventPayload,
): Promise<PublicEvent> {
  const data = await apiRequest<{ event: PublicEvent }>(`/events/${id}`, {
    method: 'PUT',
    token,
    body: payload,
  });
  return data.event;
}

export async function deleteEvent(token: string, id: string): Promise<void> {
  await apiRequest<void>(`/events/${id}`, {
    method: 'DELETE',
    token,
  });
}

export async function addEventSeats(
  token: string,
  id: string,
  payload: AddSeatsPayload,
): Promise<PublicEvent> {
  const data = await apiRequest<{ event: PublicEvent }>(`/events/${id}/add-seats`, {
    method: 'POST',
    token,
    body: payload,
  });
  return data.event;
}
