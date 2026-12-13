export type BookingStatus = 'CONFIRMED' | 'CANCELLED';

export interface PublicBooking {
  id: string;
  eventId: string;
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
  id: string;
  eventCode: string;
  name: string;
  venue: string;
  category: string;
  eventDate: string;
}

export interface BookingHistoryItem extends PublicBooking {
  cancelledAt: string | null;
  event: BookingEventSummary;
}

export interface CreateBookingPayload {
  tickets: number;
}
