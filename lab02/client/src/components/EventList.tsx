import type { CampusEvent } from '../types/event';

interface EventListProps {
  events: CampusEvent[];
  loading: boolean;
  editingId: number | null;
  rsvpLoadingId: number | null;
  onViewDetails: (event: CampusEvent) => void;
  onEdit: (event: CampusEvent) => void;
  onDelete: (event: CampusEvent) => void;
  onRsvp: (event: CampusEvent, action: 'register' | 'cancel') => void;
}

function formatDate(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function EventList({
  events,
  loading,
  editingId,
  rsvpLoadingId,
  onViewDetails,
  onEdit,
  onDelete,
  onRsvp,
}: EventListProps) {
  if (loading) {
    return <p className="status-text">Loading events...</p>;
  }

  if (events.length === 0) {
    return (
      <div className="empty-state card">
        <p>No events yet. Create the first event!</p>
      </div>
    );
  }

  return (
    <div className="event-list">
      {events.map((ev) => (
        <article
          key={ev.id}
          className={`event-card card ${editingId === ev.id ? 'is-editing' : ''}`}
        >
          <div className="event-card-header">
            <span className={`badge badge-${ev.category.toLowerCase()}`}>
              {ev.category}
            </span>
            <span className="event-capacity">
              {ev.registeredCount} / {ev.capacity} seats
              {ev.registeredCount >= ev.capacity ? ' (Full)' : ''}
            </span>
          </div>

          <h3>
            <button
              type="button"
              className="event-title-btn"
              onClick={() => onViewDetails(ev)}
            >
              {ev.title}
            </button>
          </h3>

          <div className="event-meta">
            <span>📅 {formatDate(ev.eventDate)}</span>
            <span>📍 {ev.location}</span>
          </div>

          {ev.description && <p className="event-description">{ev.description}</p>}

          <div className="event-actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={rsvpLoadingId === ev.id || ev.registeredCount >= ev.capacity}
              onClick={() => onRsvp(ev, 'register')}
            >
              {ev.registeredCount >= ev.capacity ? 'Full' : 'RSVP'}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={rsvpLoadingId === ev.id || ev.registeredCount <= 0}
              onClick={() => onRsvp(ev, 'cancel')}
            >
              Cancel RSVP
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onViewDetails(ev)}
            >
              View Details
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onEdit(ev)}
            >
              Edit
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => onDelete(ev)}
            >
              Delete
            </button>
          </div>
        </article>
      ))}
    </div>
  );
}
