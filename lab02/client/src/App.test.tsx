import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import * as eventsApi from './api/events';
import type { CampusEvent } from './types/event';

vi.mock('./api/events');

const workshopEvent: CampusEvent = {
  id: 1,
  title: 'AI Agents Workshop',
  description: 'Learn agents',
  location: 'Room B204',
  eventDate: '2026-12-20T10:00:00.000Z',
  capacity: 50,
  registeredCount: 10,
  category: 'Workshop',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

const socialEvent: CampusEvent = {
  id: 2,
  title: 'Music Night',
  description: 'Acoustic live',
  location: 'Courtyard',
  eventDate: '2026-12-21T18:00:00.000Z',
  capacity: 100,
  registeredCount: 0,
  category: 'Social',
  createdAt: '2026-12-02T00:00:00.000Z',
  updatedAt: '2026-12-02T00:00:00.000Z',
};

describe('Bug Hunt: App filter consistency on create', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(eventsApi.fetchEvents).mockImplementation(async (filters) => {
      if (filters?.category === 'Workshop') {
        return [workshopEvent];
      }
      return [workshopEvent, socialEvent];
    });
    vi.mocked(eventsApi.createEvent).mockResolvedValue(socialEvent);
  });

  it('does not show a newly created Social event when Workshop filter is active', async () => {
    const user = userEvent.setup();
    render(<App />);

    await screen.findByText('AI Agents Workshop');

    const searchRegion = screen.getByRole('search', { name: /filter campus events/i });
    const filterSelect = within(searchRegion).getByLabelText('Category');
    await user.selectOptions(filterSelect, 'Workshop');

    await waitFor(() => {
      expect(eventsApi.fetchEvents).toHaveBeenCalledWith({
        category: 'Workshop',
        q: '',
      });
      expect(screen.queryByText('Music Night')).not.toBeInTheDocument();
    });

    await user.type(screen.getByLabelText(/^title/i), 'Music Night');
    await user.type(screen.getByLabelText(/location/i), 'Courtyard');
    await user.clear(screen.getByLabelText(/date & time/i));
    await user.type(screen.getByLabelText(/date & time/i), '2026-12-21T18:00');
    await user.clear(screen.getByLabelText(/capacity/i));
    await user.type(screen.getByLabelText(/capacity/i), '100');
    await user.selectOptions(screen.getByLabelText(/category \*/i), 'Social');

    await user.click(screen.getByRole('button', { name: /^create event$/i }));

    await waitFor(() => {
      expect(eventsApi.createEvent).toHaveBeenCalledTimes(1);
      expect(screen.queryByText('Music Night')).not.toBeInTheDocument();
    });

    expect(screen.getByText('AI Agents Workshop')).toBeInTheDocument();
  });
});
