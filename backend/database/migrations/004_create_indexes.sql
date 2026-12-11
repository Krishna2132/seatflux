CREATE INDEX idx_events_event_date ON events (event_date);

CREATE INDEX idx_events_category_event_date ON events (LOWER(category), event_date);

CREATE INDEX idx_events_venue_lower ON events (LOWER(venue));

CREATE INDEX idx_events_price ON events (price);

CREATE INDEX idx_bookings_user_id_booked_at ON bookings (user_id, booked_at DESC);

CREATE INDEX idx_bookings_event_id_status ON bookings (event_id, status);
