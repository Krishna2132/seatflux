import { EventId } from './event.types';

export type BookingId = string;

export type BookingStatus = 'CONFIRMED' | 'CANCELLED';

export interface BookingRecord {
  id: BookingId;
  user_id: string;
  event_id: EventId;
  tickets: number;
  unit_price: string;
  total_price: string;
  status: BookingStatus;
  booked_at: Date;
  cancelled_at: Date | null;
  updated_at: Date;
}

export interface CreateBookingInput {
  tickets: number;
}

export interface PublicBooking {
  id: BookingId;
  eventId: EventId;
  tickets: number;
  unitPrice: string;
  totalPrice: string;
  status: BookingStatus;
  bookedAt: string;
}

export interface CancelledBooking extends PublicBooking {
  status: 'CANCELLED';
  cancelledAt: string;
}

export interface BookingEventSummary {
  id: EventId;
  eventCode: string;
  name: string;
  venue: string;
  category: string;
  eventDate: string;
}

export interface BookingHistoryRecord extends BookingRecord {
  event_code: string;
  event_name: string;
  event_venue: string;
  event_category: string;
  event_date: Date;
}

export interface BookingHistoryItem extends PublicBooking {
  cancelledAt: string | null;
  event: BookingEventSummary;
}

export interface BookingTransactionResult {
  booking: BookingRecord;
  remainingSeats: number;
}
