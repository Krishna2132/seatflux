import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AdminOverviewPage } from '../pages/admin/AdminOverviewPage';
import { AdminEventsPage } from '../pages/admin/AdminEventsPage';
import * as AuthContextModule from '../context/AuthContext';
import * as EventsApi from '../api/events.api';

const futureDate = new Date(Date.now() + 86400_000 * 10).toISOString();

describe('Admin pages', () => {
  it('computes overview stats strictly from loaded upcoming events', async () => {
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      user: { id: 'a1', name: 'Admin', email: 'admin@example.com', role: 'ADMIN' },
      token: 'jwt-admin',
      isAuthenticated: true,
      isAdmin: true,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
    });

    vi.spyOn(EventsApi, 'listUpcomingEvents').mockResolvedValue([
      {
        id: 'e1',
        eventCode: 'EVT-1',
        name: 'Event One',
        description: null,
        venue: 'Venue A',
        category: 'Music',
        eventDate: futureDate,
        price: '100.00',
        totalSeats: 50,
        availableSeats: 20,
        createdAt: futureDate,
        updatedAt: futureDate,
      },
      {
        id: 'e2',
        eventCode: 'EVT-2',
        name: 'Event Two',
        description: null,
        venue: 'Venue B',
        category: 'Tech',
        eventDate: futureDate,
        price: '200.00',
        totalSeats: 30,
        availableSeats: 0,
        createdAt: futureDate,
        updatedAt: futureDate,
      },
    ]);

    render(
      <MemoryRouter>
        <AdminOverviewPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('80')).toBeInTheDocument();
    expect(screen.getByText('60')).toBeInTheDocument();
  });

  it('opens Add Seats modal and submits positive integer quantity', async () => {
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      user: { id: 'a1', name: 'Admin', email: 'admin@example.com', role: 'ADMIN' },
      token: 'jwt-admin',
      isAuthenticated: true,
      isAdmin: true,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
    });

    vi.spyOn(EventsApi, 'listUpcomingEvents').mockResolvedValue([
      {
        id: 'e1',
        eventCode: 'EVT-1',
        name: 'Event One',
        description: null,
        venue: 'Venue A',
        category: 'Music',
        eventDate: futureDate,
        price: '100.00',
        totalSeats: 50,
        availableSeats: 20,
        createdAt: futureDate,
        updatedAt: futureDate,
      },
    ]);

    const addSeatsSpy = vi.spyOn(EventsApi, 'addEventSeats').mockResolvedValue({
      id: 'e1',
      eventCode: 'EVT-1',
      name: 'Event One',
      description: null,
      venue: 'Venue A',
      category: 'Music',
      eventDate: futureDate,
      price: '100.00',
      totalSeats: 75,
      availableSeats: 45,
      createdAt: futureDate,
      updatedAt: futureDate,
    });

    render(
      <MemoryRouter>
        <AdminEventsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Event One')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Add seats to Event One'));
    const input = await screen.findByRole('spinbutton');
    fireEvent.change(input, { target: { value: '25' } });
    fireEvent.click(screen.getByRole('button', { name: /^add seats$/i }));

    await waitFor(() => {
      expect(addSeatsSpy).toHaveBeenCalledWith('jwt-admin', 'e1', { seats: 25 });
    });
  });
});
