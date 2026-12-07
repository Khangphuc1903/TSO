import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { EventForm } from './EventForm';

describe('EventForm', () => {
  it('shows inline error when title is empty and does not submit', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);

    render(
      <EventForm
        editingEvent={null}
        submitting={false}
        onSubmit={onSubmit}
        onCancelEdit={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Create Event' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Title is required');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('shows inline error when capacity is zero', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);

    render(
      <EventForm
        editingEvent={null}
        submitting={false}
        onSubmit={onSubmit}
        onCancelEdit={vi.fn()}
      />,
    );

    await user.type(screen.getByLabelText(/title/i), 'AI Workshop');
    await user.type(screen.getByLabelText(/date & time/i), '2026-12-20T10:00');
    await user.type(screen.getByLabelText(/location/i), 'Room B204');
    const capacityInput = screen.getByLabelText(/capacity/i);
    await user.clear(capacityInput);
    await user.type(capacityInput, '0');

    await user.click(screen.getByRole('button', { name: 'Create Event' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Capacity must be a positive integer');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('submits trimmed payload when all fields are valid', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);

    render(
      <EventForm
        editingEvent={null}
        submitting={false}
        onSubmit={onSubmit}
        onCancelEdit={vi.fn()}
      />,
    );

    await user.type(screen.getByLabelText(/title/i), '  AI Workshop  ');
    await user.selectOptions(screen.getByLabelText(/category/i), 'Seminar');
    await user.type(screen.getByLabelText(/date & time/i), '2026-12-20T10:00');
    await user.type(screen.getByLabelText(/location/i), '  Room B204  ');

    await user.click(screen.getByRole('button', { name: 'Create Event' }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      title: 'AI Workshop',
      location: 'Room B204',
      category: 'Seminar',
      capacity: 30,
    });
  });
});
