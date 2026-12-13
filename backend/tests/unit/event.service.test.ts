import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addEventSeats as addEventSeatsRepo,
  createEvent as createEventRepo,
  deleteEvent as deleteEventRepo,
  listUpcomingEvents as listUpcomingEventsRepo,
  searchUpcomingEvents as searchUpcomingEventsRepo,
  updateEvent as updateEventRepo,
} from '../../src/repositories/event.repository';
import {
  addEventSeats,
  createEvent,
  deleteEvent,
  listUpcomingEvents,
  searchUpcomingEvents,
  updateEvent,
} from '../../src/services/event.service';
import { EventRecord, EventSearchFilters, UpdateEventInput } from '../../src/types/event.types';

vi.mock('../../src/repositories/event.repository', () => ({
  addEventSeats: vi.fn(),
  createEvent: vi.fn(),
  listUpcomingEvents: vi.fn(),
  searchUpcomingEvents: vi.fn(),
  updateEvent: vi.fn(),
  deleteEvent: vi.fn(),
}));

const SAMPLE_EVENT_ID = '550e8400-e29b-41d4-a716-446655440000';

function buildEventRecord(overrides: Partial<EventRecord> = {}): EventRecord {
  return {
    id: SAMPLE_EVENT_ID,
    event_code: 'EVT-2027-001',
    name: 'Technology Summit',
    description: 'Developer conference',
    venue: 'Mumbai Convention Centre',
    category: 'Conference',
    event_date: new Date('2027-03-15T04:30:00.000Z'),
    price: '499.00',
    total_seats: 100,
    available_seats: 100,
    created_at: new Date('2027-01-01T10:00:00.000Z'),
    updated_at: new Date('2027-01-01T10:00:00.000Z'),
    ...overrides,
  };
}

describe('event management service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('createEvent', () => {
    it('normalizes input, delegates creation to repository, and maps PublicEvent', async () => {
      const record = buildEventRecord();
      vi.mocked(createEventRepo).mockResolvedValueOnce(record);

      const created = await createEvent({
        eventCode: '  evt-2027-001  ',
        name: '  Technology Summit  ',
        description: '  Developer conference  ',
        venue: '  Mumbai Convention Centre  ',
        category: '  Conference  ',
        eventDate: new Date('2027-03-15T04:30:00.000Z'),
        price: '499.00',
        totalSeats: 100,
      });

      expect(createEventRepo).toHaveBeenCalledWith({
        eventCode: 'EVT-2027-001',
        name: 'Technology Summit',
        description: 'Developer conference',
        venue: 'Mumbai Convention Centre',
        category: 'Conference',
        eventDate: new Date('2027-03-15T04:30:00.000Z'),
        price: '499.00',
        totalSeats: 100,
      });
      expect(created).toEqual({
        id: record.id,
        eventCode: 'EVT-2027-001',
        name: 'Technology Summit',
        description: 'Developer conference',
        venue: 'Mumbai Convention Centre',
        category: 'Conference',
        eventDate: '2027-03-15T04:30:00.000Z',
        price: '499.00',
        totalSeats: 100,
        availableSeats: 100,
        createdAt: '2027-01-01T10:00:00.000Z',
        updatedAt: '2027-01-01T10:00:00.000Z',
      });
    });

    it('propagates 409 duplicate event code errors and sanitizes unexpected DB errors', async () => {
      vi.mocked(createEventRepo).mockRejectedValueOnce(
        Object.assign(new Error('An event with this event code already exists'), {
          statusCode: 409,
        }),
      );

      await expect(
        createEvent({
          eventCode: 'EVT-2027-001',
          name: 'Duplicate',
          description: null,
          venue: 'Hall',
          category: 'Concert',
          eventDate: new Date('2027-04-01T10:00:00.000Z'),
          price: '100.00',
          totalSeats: 50,
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        message: 'An event with this event code already exists',
      });

      vi.mocked(createEventRepo).mockRejectedValueOnce(
        new Error('ECONNREFUSED postgresql://secret@localhost:5432/seatflux_db'),
      );

      await expect(
        createEvent({
          eventCode: 'EVT-2027-002',
          name: 'Crash Test',
          description: null,
          venue: 'Hall',
          category: 'Concert',
          eventDate: new Date('2027-04-01T10:00:00.000Z'),
          price: '100.00',
          totalSeats: 50,
        }),
      ).rejects.toThrow('Unable to create event');
    });
  });

  describe('listUpcomingEvents & searchUpcomingEvents', () => {
    it('lists upcoming events including sold-out events mapped to PublicEvent', async () => {
      vi.mocked(listUpcomingEventsRepo).mockResolvedValueOnce([
        buildEventRecord({ available_seats: 0 }),
      ]);

      const events = await listUpcomingEvents();

      expect(listUpcomingEventsRepo).toHaveBeenCalledTimes(1);
      expect(events).toHaveLength(1);
      expect(events[0]?.availableSeats).toBe(0);
    });

    it('forwards search filters unchanged to the repository and maps results', async () => {
      const filters: EventSearchFilters = {
        name: 'technology',
        venue: 'mumbai',
        category: 'Conference',
        startDate: new Date('2027-03-01T00:00:00.000Z'),
        endDate: new Date('2027-03-31T23:59:59.000Z'),
        minPrice: '100.00',
        maxPrice: '1000.00',
      };
      vi.mocked(searchUpcomingEventsRepo).mockResolvedValueOnce([buildEventRecord()]);

      const results = await searchUpcomingEvents(filters);

      expect(searchUpcomingEventsRepo).toHaveBeenCalledWith(filters);
      expect(results).toHaveLength(1);
      expect(results[0]?.eventCode).toBe('EVT-2027-001');
    });

    it('wraps unexpected query failures cleanly without leaking internals', async () => {
      vi.mocked(listUpcomingEventsRepo).mockRejectedValueOnce(new Error('raw pg socket failure'));
      await expect(listUpcomingEvents()).rejects.toThrow('Unable to retrieve upcoming events');

      vi.mocked(searchUpcomingEventsRepo).mockRejectedValueOnce(new Error('raw pg socket failure'));
      await expect(searchUpcomingEvents({ name: 'tech' })).rejects.toThrow(
        'Unable to search upcoming events',
      );
    });
  });

  describe('updateEvent', () => {
    it('updates permitted metadata, strips seat inventory fields, and returns updated PublicEvent', async () => {
      const updatedRecord = buildEventRecord({
        name: 'Updated Summit',
        available_seats: 42,
        updated_at: new Date('2027-01-02T12:00:00.000Z'),
      });
      vi.mocked(updateEventRepo).mockResolvedValueOnce(updatedRecord);

      const injectedPayload = {
        name: '  Updated Summit  ',
        totalSeats: 999,
        availableSeats: 999,
      } as unknown as UpdateEventInput;

      const updated = await updateEvent(SAMPLE_EVENT_ID, injectedPayload);

      expect(updateEventRepo).toHaveBeenCalledWith(SAMPLE_EVENT_ID, {
        name: 'Updated Summit',
      });
      expect(updated.name).toBe('Updated Summit');
      expect(updated.availableSeats).toBe(42);
      expect(updated.createdAt).toBe('2027-01-01T10:00:00.000Z');
      expect(updated.updatedAt).toBe('2027-01-02T12:00:00.000Z');
    });

    it('throws HTTP 404 when the target event does not exist and propagates 409 conflicts', async () => {
      vi.mocked(updateEventRepo).mockResolvedValueOnce(null);

      await expect(updateEvent(SAMPLE_EVENT_ID, { name: 'Missing' })).rejects.toMatchObject({
        statusCode: 404,
        message: 'Event not found',
      });

      vi.mocked(updateEventRepo).mockRejectedValueOnce(
        Object.assign(new Error('An event with this event code already exists'), {
          statusCode: 409,
        }),
      );

      await expect(updateEvent(SAMPLE_EVENT_ID, { eventCode: 'TAKEN-CODE' })).rejects.toMatchObject({
        statusCode: 409,
      });
    });
  });

  describe('deleteEvent', () => {
    it('deletes an existing event cleanly when repository returns true', async () => {
      vi.mocked(deleteEventRepo).mockResolvedValueOnce(true);

      await expect(deleteEvent(SAMPLE_EVENT_ID)).resolves.toBeUndefined();
      expect(deleteEventRepo).toHaveBeenCalledWith(SAMPLE_EVENT_ID);
    });

    it('throws HTTP 404 when event does not exist and propagates HTTP 409 booking conflict', async () => {
      vi.mocked(deleteEventRepo).mockResolvedValueOnce(false);

      await expect(deleteEvent(SAMPLE_EVENT_ID)).rejects.toMatchObject({
        statusCode: 404,
        message: 'Event not found',
      });

      vi.mocked(deleteEventRepo).mockRejectedValueOnce(
        Object.assign(
          new Error('Event cannot be deleted because it has existing booking history'),
          { statusCode: 409 },
        ),
      );

      await expect(deleteEvent(SAMPLE_EVENT_ID)).rejects.toMatchObject({
        statusCode: 409,
        message: 'Event cannot be deleted because it has existing booking history',
      });
    });
  });

  describe('addEventSeats', () => {
    it('adds positive integer seats cleanly and returns updated PublicEvent DTO', async () => {
      const updatedRecord = buildEventRecord({
        total_seats: 150,
        available_seats: 125,
        updated_at: new Date('2027-01-03T12:00:00.000Z'),
      });
      vi.mocked(addEventSeatsRepo).mockResolvedValueOnce(updatedRecord);

      const updated = await addEventSeats(SAMPLE_EVENT_ID, 50);

      expect(addEventSeatsRepo).toHaveBeenCalledWith(SAMPLE_EVENT_ID, 50);
      expect(updated.totalSeats).toBe(150);
      expect(updated.availableSeats).toBe(125);
      expect(updated.updatedAt).toBe('2027-01-03T12:00:00.000Z');
    });

    it('rejects invalid event IDs and zero, negative, or decimal seat quantities with HTTP 400 before calling repository', async () => {
      await expect(addEventSeats('not-a-uuid', 20)).rejects.toMatchObject({ statusCode: 400 });
      await expect(addEventSeats(SAMPLE_EVENT_ID, 0)).rejects.toMatchObject({ statusCode: 400 });
      await expect(addEventSeats(SAMPLE_EVENT_ID, -5)).rejects.toMatchObject({ statusCode: 400 });
      await expect(addEventSeats(SAMPLE_EVENT_ID, 4.5)).rejects.toMatchObject({ statusCode: 400 });

      expect(addEventSeatsRepo).not.toHaveBeenCalled();
    });

    it('throws HTTP 404 when missing, propagates 409 capacity/started conflicts, and masks unexpected errors', async () => {
      vi.mocked(addEventSeatsRepo).mockResolvedValueOnce(null);
      await expect(addEventSeats(SAMPLE_EVENT_ID, 25)).rejects.toMatchObject({
        statusCode: 404,
        message: 'Event not found',
      });

      vi.mocked(addEventSeatsRepo).mockRejectedValueOnce(
        Object.assign(new Error('Requested seat addition exceeds maximum event capacity'), {
          statusCode: 409,
        }),
      );
      await expect(addEventSeats(SAMPLE_EVENT_ID, 25)).rejects.toMatchObject({
        statusCode: 409,
        message: 'Requested seat addition exceeds maximum event capacity',
      });

      vi.mocked(addEventSeatsRepo).mockRejectedValueOnce(new Error('raw pg socket closed'));
      await expect(addEventSeats(SAMPLE_EVENT_ID, 25)).rejects.toThrow(
        'Unable to add event seats',
      );
    });
  });
});
