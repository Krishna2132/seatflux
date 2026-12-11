CREATE TABLE events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_code VARCHAR(50) NOT NULL UNIQUE CHECK (char_length(trim(event_code)) > 0),
  name VARCHAR(200) NOT NULL CHECK (char_length(trim(name)) > 0),
  description TEXT,
  venue VARCHAR(200) NOT NULL CHECK (char_length(trim(venue)) > 0),
  category VARCHAR(80) NOT NULL CHECK (char_length(trim(category)) > 0),
  event_date TIMESTAMPTZ NOT NULL,
  price NUMERIC(10, 2) NOT NULL CHECK (price >= 0),
  total_seats INTEGER NOT NULL CHECK (total_seats >= 0),
  available_seats INTEGER NOT NULL CHECK (available_seats >= 0 AND available_seats <= total_seats),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
