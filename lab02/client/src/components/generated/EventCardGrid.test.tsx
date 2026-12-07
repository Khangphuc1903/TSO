import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { CampusEvent } from '../../types/event';
import { EventCardGrid } from './EventCardGrid';

const sampleEvent: CampusEvent = {
  id: 1,
  title: 'Hội thảo AI & Robotics',
  description: 'Giới thiệu ứng dụng AI cho sinh viên.',
  location: 'Hội trường B204',
  eventDate: '2026-12-20T09:00:00.000Z',
  capacity: 50,
  registeredCount: 20,
  category: 'Workshop',
  createdAt: '2026-12-01T08:00:00.000Z',
  updatedAt: '2026-12-01T08:00:00.000Z',
};

describe('EventCardGrid (generated UI)', () => {
  it('renders grid and list layouts with accessible progressbar', () => {
    const { container, rerender } = render(
      <EventCardGrid
        events={[sampleEvent]}
        loading={false}
        editingId={null}
        rsvpLoadingId={null}
        viewMode="grid"
        onViewDetails={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        onRsvp={vi.fn()}
      />
    );

    expect(container.querySelector('.event-grid')).toBeInTheDocument();
    const progressbar = screen.getByRole('progressbar', {
      name: /Seat occupancy for Hội thảo AI & Robotics/i,
    });
    expect(progressbar).toHaveAttribute('aria-valuenow', '20');
    expect(progressbar).toHaveAttribute('aria-valuemax', '50');

    rerender(
      <EventCardGrid
        events={[sampleEvent]}
        loading={false}
        editingId={null}
        rsvpLoadingId={null}
        viewMode="list"
        onViewDetails={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        onRsvp={vi.fn()}
      />
    );
    expect(container.querySelector('.event-list')).toBeInTheDocument();
  });

  it('calls onRsvp when RSVP is clicked', async () => {
    const user = userEvent.setup();
    const onRsvp = vi.fn();

    render(
      <EventCardGrid
        events={[sampleEvent]}
        loading={false}
        editingId={null}
        rsvpLoadingId={null}
        viewMode="grid"
        onViewDetails={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        onRsvp={onRsvp}
      />
    );

    await user.click(screen.getByRole('button', { name: 'RSVP' }));
    expect(onRsvp).toHaveBeenCalledWith(sampleEvent, 'register');
  });
});
