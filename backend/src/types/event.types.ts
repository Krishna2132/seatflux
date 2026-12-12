export type EventId = string;

export interface EventRecord {
  id: EventId;
  event_code: string;
  name: string;
  description: string | null;
  venue: string;
  category: string;
  event_date: Date;
  price: string;
  total_seats: number;
  available_seats: number;
  created_at: Date;
  updated_at: Date;
}

export interface PublicEvent {
  id: EventId;
  eventCode: string;
  name: string;
  description: string | null;
  venue: string;
  category: string;
  eventDate: string;
  price: string;
  totalSeats: number;
  availableSeats: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateEventInput {
  eventCode: string;
  name: string;
  description: string | null;
  venue: string;
  category: string;
  eventDate: Date;
  price: string;
  totalSeats: number;
}

export interface UpdateEventInput {
  eventCode?: string;
  name?: string;
  description?: string | null;
  venue?: string;
  category?: string;
  eventDate?: Date;
  price?: string;
}

export interface EventSearchFilters {
  name?: string;
  venue?: string;
  category?: string;
  startDate?: Date;
  endDate?: Date;
  minPrice?: string;
  maxPrice?: string;
}
