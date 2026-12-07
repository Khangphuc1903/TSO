import { useEffect, useState, FormEvent } from 'react';
import {
  EVENT_CATEGORIES,
  type CampusEvent,
  type EventCategory,
  type EventPayload,
} from '../types/event';

interface EventFormProps {
  editingEvent: CampusEvent | null;
  submitting: boolean;
  onSubmit: (payload: EventPayload) => Promise<void>;
  onCancelEdit: () => void;
}

function toDatetimeLocalValue(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  const offsetMs = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

export function EventForm({
  editingEvent,
  submitting,
  onSubmit,
  onCancelEdit,
}: EventFormProps) {
  const [title, setTitle] = useState('');
  const [location, setLocation] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [capacity, setCapacity] = useState('30');
  const [category, setCategory] = useState<EventCategory>('Workshop');
  const [description, setDescription] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (editingEvent) {
      setTitle(editingEvent.title);
      setLocation(editingEvent.location);
      setEventDate(toDatetimeLocalValue(editingEvent.eventDate));
      setCapacity(String(editingEvent.capacity));
      setCategory(editingEvent.category);
      setDescription(editingEvent.description);
      setValidationError(null);
    } else {
      setTitle('');
      setLocation('');
      setEventDate('');
      setCapacity('30');
      setCategory('Workshop');
      setDescription('');
      setValidationError(null);
    }
  }, [editingEvent]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setValidationError(null);

    const trimmedTitle = title.trim();
    const trimmedLocation = location.trim();
    const parsedCapacity = Number(capacity);

    if (!trimmedTitle) {
      setValidationError('Title is required');
      return;
    }
    if (!trimmedLocation) {
      setValidationError('Location is required');
      return;
    }
    if (!eventDate) {
      setValidationError('Event date is required');
      return;
    }
    if (!Number.isInteger(parsedCapacity) || parsedCapacity <= 0) {
      setValidationError('Capacity must be a positive integer');
      return;
    }

    try {
      await onSubmit({
        title: trimmedTitle,
        description: description.trim(),
        location: trimmedLocation,
        eventDate: new Date(eventDate).toISOString(),
        capacity: parsedCapacity,
        category,
      });

      if (!editingEvent) {
        setTitle('');
        setLocation('');
        setEventDate('');
        setCapacity('30');
        setCategory('Workshop');
        setDescription('');
      }
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : 'Failed to save event');
    }
  }

  return (
    <form className="event-form card" onSubmit={handleSubmit} noValidate>
      <h2>{editingEvent ? 'Edit Event' : 'Create New Event'}</h2>

      {validationError && (
        <div className="error-banner" role="alert">
          {validationError}
        </div>
      )}

      <div className="form-grid">
        <label className="field">
          <span>Title *</span>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. AI Agents Workshop"
            maxLength={120}
            aria-required="true"
          />
        </label>

        <label className="field">
          <span>Category *</span>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as EventCategory)}
            aria-required="true"
          >
            {EVENT_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>Date & Time *</span>
          <input
            type="datetime-local"
            value={eventDate}
            onChange={(e) => setEventDate(e.target.value)}
            aria-required="true"
          />
        </label>

        <label className="field">
          <span>Location *</span>
          <input
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="e.g. Room B204"
            maxLength={120}
            aria-required="true"
          />
        </label>

        <label className="field">
          <span>Capacity *</span>
          <input
            type="number"
            min={1}
            value={capacity}
            onChange={(e) => setCapacity(e.target.value)}
            aria-required="true"
          />
        </label>
      </div>

      <label className="field">
        <span>Description</span>
        <textarea
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Optional details about agenda, speakers, or prerequisites..."
          maxLength={1000}
        />
      </label>

      <div className="form-actions">
        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting
            ? 'Saving...'
            : editingEvent
              ? 'Save Changes'
              : 'Create Event'}
        </button>
        {editingEvent && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onCancelEdit}
            disabled={submitting}
          >
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
