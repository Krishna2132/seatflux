export interface PublicEvent {
  id: string;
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

export interface CreateEventPayload {
  eventCode: string;
  name: string;
  description?: string | null;
  venue: string;
  category: string;
  eventDate: string;
  price: number | string;
  totalSeats: number;
}

export interface UpdateEventPayload {
  eventCode?: string;
  name?: string;
  description?: string | null;
  venue?: string;
  category?: string;
  eventDate?: string;
  price?: number | string;
}

export interface EventSearchFilters {
  name?: string;
  venue?: string;
  category?: string;
  startDate?: string;
  endDate?: string;
  minPrice?: string;
  maxPrice?: string;
}

export interface AddSeatsPayload {
  seats: number;
}
