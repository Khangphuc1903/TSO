import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { EventList } from './EventList';
import type { CampusEvent } from '../types/event';

const baseEvent: CampusEvent = {
  id: 1,
  title: 'TypeScript Workshop',
  description: 'Hands-on session',
  location: 'Room B204',
  eventDate: '2026-12-25T10:00:00.000Z',
  capacity: 10,
  registeredCount: 0,
  category: 'Workshop',
  createdAt: '2026-12-01T08:00:00.000Z',
  updatedAt: '2026-12-01T08:00:00.000Z',
};

describe('EventList US-07 RSVP', () => {
  it('renders seat counter and calls onRsvp for register and cancel', async () => {
    const user = userEvent.setup();
    const onRsvp = vi.fn();
    const eventWithSeats: CampusEvent = { ...baseEvent, registeredCount: 3 };

    render(
      <EventList
        events={[eventWithSeats]}
        loading={false}
        editingId={null}
        rsvpLoadingId={null}
        onViewDetails={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        onRsvp={onRsvp}
      />,
    );

    expect(screen.getByText('3 / 10 seats')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'RSVP' }));
    expect(onRsvp).toHaveBeenCalledWith(eventWithSeats, 'register');

    await user.click(screen.getByRole('button', { name: 'Cancel RSVP' }));
    expect(onRsvp).toHaveBeenCalledWith(eventWithSeats, 'cancel');
  });

  it('disables RSVP when full and disables Cancel RSVP when 0 registered', () => {
    const fullEvent: CampusEvent = { ...baseEvent, id: 1, capacity: 5, registeredCount: 5 };
    const emptyEvent: CampusEvent = { ...baseEvent, id: 2, title: 'Empty Event', capacity: 5, registeredCount: 0 };

    render(
      <EventList
        events={[fullEvent, emptyEvent]}
        loading={false}
        editingId={null}
        rsvpLoadingId={null}
        onViewDetails={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        onRsvp={vi.fn()}
      />,
    );

    expect(screen.getByText('5 / 5 seats (Full)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Full' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'RSVP' })).toBeEnabled();

    const cancelButtons = screen.getAllByRole('button', { name: 'Cancel RSVP' });
    expect(cancelButtons[0]).toBeEnabled();
    expect(cancelButtons[1]).toBeDisabled();
  });
});
