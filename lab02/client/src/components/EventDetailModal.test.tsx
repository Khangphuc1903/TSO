import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { EventDetailModal } from './EventDetailModal';
import type { CampusEvent } from '../types/event';

const sampleEvent: CampusEvent = {
  id: 1,
  title: 'Campus Hackathon',
  description: '24-hour coding challenge',
  location: 'Innovation Hub',
  eventDate: '2026-12-25T09:00:00.000Z',
  capacity: 100,
  registeredCount: 0,
  category: 'Workshop',
  createdAt: '2026-12-01T08:00:00.000Z',
  updatedAt: '2026-12-01T08:00:00.000Z',
};

describe('EventDetailModal', () => {
  it('renders event details when open', () => {
    render(
      <EventDetailModal
        event={sampleEvent}
        loading={false}
        error={null}
        isOpen={true}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Campus Hackathon' })).toBeInTheDocument();
    expect(screen.getByText('24-hour coding challenge')).toBeInTheDocument();
    expect(screen.getByText('Innovation Hub')).toBeInTheDocument();
  });

  it('closes when Escape is pressed', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    render(
      <EventDetailModal
        event={sampleEvent}
        loading={false}
        error={null}
        isOpen={true}
        onClose={onClose}
      />,
    );

    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders error alert when loading fails', () => {
    render(
      <EventDetailModal
        event={null}
        loading={false}
        error="Event not found"
        isOpen={true}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Event not found');
  });
});
