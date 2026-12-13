import { apiRequest } from './client';
import {
  BookingHistoryItem,
  CancelledBooking,
  CreateBookingPayload,
  PublicBooking,
} from '../types/booking.types';

export async function bookEventTickets(
  token: string,
  eventId: string,
  payload: CreateBookingPayload,
): Promise<PublicBooking> {
  const data = await apiRequest<{ booking: PublicBooking }>(`/events/${eventId}/book`, {
    method: 'POST',
    token,
    body: payload,
  });
  return data.booking;
}

export async function getMyBookings(
  token: string,
  signal?: AbortSignal,
): Promise<BookingHistoryItem[]> {
  const data = await apiRequest<{ bookings: BookingHistoryItem[] }>('/bookings/me', {
    token,
    signal,
  });
  return data.bookings;
}

export async function cancelBooking(
  token: string,
  bookingId: string,
): Promise<CancelledBooking> {
  const data = await apiRequest<{ booking: CancelledBooking }>(`/bookings/${bookingId}/cancel`, {
    method: 'POST',
    token,
  });
  return data.booking;
}
