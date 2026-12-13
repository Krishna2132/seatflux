import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { EventDetailPage } from '../pages/public/EventDetailPage';
import { MyBookingsPage } from '../pages/user/MyBookingsPage';
import * as AuthContextModule from '../context/AuthContext';
import * as EventsApi from '../api/events.api';
import * as BookingsApi from '../api/bookings.api';

const futureDate = new Date(Date.now() + 86400_000 * 7).toISOString();

describe('Booking and cancellation flows', () => {
  it('increments ticket quantity, calculates total, and confirms booking', async () => {
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      user: { id: 'u1', name: 'Alex', email: 'alex@example.com', role: 'USER' },
      token: 'jwt-user',
      isAuthenticated: true,
      isAdmin: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
    });

    vi.spyOn(EventsApi, 'listUpcomingEvents').mockResolvedValue([
      {
        id: 'evt-1',
        eventCode: 'EVT-001',
        name: 'Tech Summit',
        description: 'Annual conference',
        venue: 'Mumbai',
        category: 'Technology',
        eventDate: futureDate,
        price: '500.00',
        totalSeats: 100,
        availableSeats: 20,
        createdAt: futureDate,
        updatedAt: futureDate,
      },
    ]);

    const bookSpy = vi.spyOn(BookingsApi, 'bookEventTickets').mockResolvedValue({
      id: 'bkg-1',
      eventId: 'evt-1',
      tickets: 2,
      unitPrice: '500.00',
      totalPrice: '1000.00',
      status: 'CONFIRMED',
      bookedAt: new Date().toISOString(),
    });

    render(
      <MemoryRouter initialEntries={['/events/evt-1']}>
        <Routes>
          <Route path="/events/:id" element={<EventDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Tech Summit')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Increase ticket quantity'));
    fireEvent.click(screen.getByRole('button', { name: /confirm booking/i }));

    await waitFor(() => {
      expect(bookSpy).toHaveBeenCalledWith('jwt-user', 'evt-1', { tickets: 2 });
    });
    expect(await screen.findByText('Booking Confirmed')).toBeInTheDocument();
  });

  it('opens cancellation modal and cancels a confirmed upcoming booking', async () => {
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      user: { id: 'u1', name: 'Alex', email: 'alex@example.com', role: 'USER' },
      token: 'jwt-user',
      isAuthenticated: true,
      isAdmin: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
    });

    vi.spyOn(BookingsApi, 'getMyBookings').mockResolvedValue([
      {
        id: 'bkg-12345678',
        eventId: 'evt-1',
        tickets: 2,
        unitPrice: '500.00',
        totalPrice: '1000.00',
        status: 'CONFIRMED',
        bookedAt: new Date().toISOString(),
        cancelledAt: null,
        event: {
          id: 'evt-1',
          eventCode: 'EVT-001',
          name: 'Tech Summit',
          venue: 'Mumbai',
          category: 'Technology',
          eventDate: futureDate,
        },
      },
    ]);

    const cancelSpy = vi.spyOn(BookingsApi, 'cancelBooking').mockResolvedValue({
      id: 'bkg-12345678',
      eventId: 'evt-1',
      tickets: 2,
      unitPrice: '500.00',
      totalPrice: '1000.00',
      status: 'CANCELLED',
      bookedAt: new Date().toISOString(),
      cancelledAt: new Date().toISOString(),
    });

    render(
      <MemoryRouter>
        <MyBookingsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Tech Summit')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /cancel booking/i }));
    fireEvent.click(await screen.findByRole('button', { name: /confirm cancellation/i }));

    await waitFor(() => {
      expect(cancelSpy).toHaveBeenCalledWith('jwt-user', 'bkg-12345678');
    });
  });
});
