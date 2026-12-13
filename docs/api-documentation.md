# SeatFlux backend API

The local API base URL is `http://localhost:5000/api`. JSON requests use `Content-Type: application/json`. For a deployed frontend, use the deployed API URL and add the frontend's exact origin to `CORS_ORIGIN`. The [OpenAPI contract](openapi.yaml) can be imported into Swagger UI or an API client.

## Authentication and permissions

Register with `name`, `email`, and `password`. Registration creates a `USER` and returns an account without a token. Login returns `{ token, user }`. Attach `Authorization: Bearer <token>` to every events and bookings request. The user object has `id`, `name`, `email`, and `role`. Valid roles are `USER` and `ADMIN`.

Administrators can create, update, and delete events and add seats. Both roles can book tickets and see their own booking history. Cancellation requires booking ownership for both roles. Operators provision admins with `npm run db:create-admin` from `backend/`.

| Method and path | Access | Request | Success |
| --- | --- | --- | --- |
| `GET /health` | Public | | `200` `{ status: "ok", service: "seatflux-api", database: "connected" }` |
| `POST /auth/register` | Public | `{ name, email, password }` | `201` `{ user }` |
| `POST /auth/login` | Public | `{ email, password }` | `200` `{ token, user }` |
| `GET /events` | Signed in | | `200` `{ events }` |
| `GET /events/search` | Signed in | Optional query filters | `200` `{ events }` |
| `POST /events` | Admin | Event fields and `totalSeats` | `201` `{ event }` |
| `PUT /events/:id` | Admin | One or more editable event fields | `200` `{ event }` |
| `DELETE /events/:id` | Admin | | `204` with an empty body |
| `POST /events/:id/book` | Signed in | `{ "tickets": 2 }` | `201` `{ booking }` |
| `GET /bookings/me` | Signed in | | `200` `{ bookings }` |
| `POST /bookings/:id/cancel` | Owner | Empty body or `{}` | `200` `{ booking }` |
| `POST /events/:id/add-seats` | Admin | `{ "seats": 50 }` | `200` `{ event }` |

## Events and search

Event creation requires `eventCode`, `name`, `venue`, `category`, `eventDate`, `price`, and `totalSeats`. `description` is optional and accepts `null`. An event response includes those fields plus `id`, `availableSeats`, `createdAt`, and `updatedAt`. Update accepts any subset of `eventCode`, `name`, `description`, `venue`, `category`, `eventDate`, and `price`. Use the add-seats endpoint to change capacity. Adding seats increases both `totalSeats` and `availableSeats` by the requested amount and preserves occupied seats. Events with booking history cannot be deleted, even when all bookings were cancelled.

- `name` and `venue` are case-insensitive literal substring filters.
- `category` is a case-insensitive exact match.
- `startDate` and `endDate` are inclusive timestamp bounds. `minPrice` and `maxPrice` are inclusive decimal bounds. A lower bound must be at or below its upper bound.
- Search combines filters with AND. Both list endpoints return upcoming events in chronological order, including sold-out events. The current API returns the full result set.

Send timestamps with an explicit timezone, such as `2027-03-15T10:00:00+05:30` or `2027-03-15T04:30:00Z`. Responses use UTC ISO 8601 timestamps. Prices accept decimal strings or JSON numbers with up to two fractional digits. Responses use fixed-point decimal strings such as `"499.99"`. Event and booking IDs are UUIDs. Seat and ticket quantities are JSON integers from 1 to 2,147,483,647.

## Bookings

Booking responses contain `id`, `eventId`, `tickets`, `unitPrice`, `totalPrice`, `status`, and `bookedAt`. A confirmed booking snapshots its price. Cancellation returns the same booking fields with `status: "CANCELLED"` and `cancelledAt`. It restores the original ticket count to the event and leaves total capacity and the stored price snapshot intact.

History is newest first and retains cancelled bookings. Each history item adds `cancelledAt` (timestamp or `null`) and `event` with `id`, `eventCode`, `name`, `venue`, `category`, and `eventDate`. Booking, cancellation, and adding seats require the event to be upcoming when the transaction runs.

## Errors

Errors use `{ "status": "error", "message": "…" }`. The health endpoint uses `{ "status": "error", "service": "seatflux-api", "database": "unavailable" }` with `503` when PostgreSQL is unavailable. Branch on HTTP status and use `message` for display.

| Status | Meaning |
| --- | --- |
| `400` | Invalid ID, payload, JSON, or filters. Also used for booking total above the supported monetary range. |
| `401` | Missing, invalid, or expired bearer token, or incorrect login credentials. |
| `403` | Missing admin role or booking ownership. |
| `404` | Missing resource or route. |
| `409` | Duplicate email or event code, event started, insufficient availability, already cancelled, event has booking history, or seat capacity overflow. |
| `413` | JSON request exceeds the parser limit. |
| `429` | Login and registration share a limit of 20 requests per 15 minutes per client IP per process. `Retry-After` gives seconds until retry. |
| `500` | Unexpected backend error with a generic message. |

## Environment and browser access

Copy `backend/.env.example` to `backend/.env` and set a strong random `JWT_SECRET` of at least 32 characters. Configure `DATABASE_URL` for `seatflux_db` and `TEST_DATABASE_URL` for `seatflux_test`. `NODE_ENV=test` uses the isolated test connection. `PORT` defaults to `5000`, `PG_SSL` enables PostgreSQL TLS, `JWT_EXPIRES_IN` defaults to `1h`, and `BCRYPT_SALT_ROUNDS` defaults to `12`.

`CORS_ORIGIN` is a comma-separated list of exact HTTP(S) origins, such as `http://localhost:5173,https://your-preview.example`. With no configured origins, browser cross-origin access is disabled. The API accepts the `Authorization` and `Content-Type` request headers for allowed origins and exposes `Retry-After`. Cookie credentials are unnecessary. The IP limit is local to each process and uses the connection IP. Deployments behind a shared proxy or across replicas need rate limiting at the trusted ingress.
