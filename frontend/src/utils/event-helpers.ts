import { BookingHistoryItem } from '../types/booking.types';
import { EventSearchFilters, PublicEvent } from '../types/event.types';

export function calculateBookingTotal(unitPrice: string, tickets: number): string {
  if (!Number.isInteger(tickets) || tickets < 1) {
    return '0.00';
  }
  const [wholeRaw, fracRaw = '00'] = unitPrice.trim().split('.');
  if (!/^\d+$/.test(wholeRaw) || !/^\d{1,2}$/.test(fracRaw)) {
    return '0.00';
  }
  const cents = BigInt(wholeRaw) * 100n + BigInt(fracRaw.padEnd(2, '0'));
  const totalCents = cents * BigInt(tickets);
  const whole = totalCents / 100n;
  const frac = (totalCents % 100n).toString().padStart(2, '0');
  return `${whole.toString()}.${frac}`;
}

export function isEventBookable(event: PublicEvent, nowMs = Date.now()): boolean {
  const startMs = new Date(event.eventDate).getTime();
  return Number.isFinite(startMs) && startMs > nowMs && event.availableSeats > 0;
}

export function isBookingCancellable(booking: BookingHistoryItem, nowMs = Date.now()): boolean {
  if (booking.status !== 'CONFIRMED') {
    return false;
  }
  const startMs = new Date(booking.event.eventDate).getTime();
  return Number.isFinite(startMs) && startMs > nowMs;
}

export function buildSearchQueryParams(filters: EventSearchFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.name?.trim()) params.set('name', filters.name.trim());
  if (filters.venue?.trim()) params.set('venue', filters.venue.trim());
  if (filters.category?.trim()) params.set('category', filters.category.trim());
  if (filters.startDate) params.set('startDate', new Date(filters.startDate).toISOString());
  if (filters.endDate) params.set('endDate', new Date(filters.endDate).toISOString());
  if (filters.minPrice?.trim()) params.set('minPrice', filters.minPrice.trim());
  if (filters.maxPrice?.trim()) params.set('maxPrice', filters.maxPrice.trim());
  return params;
}
