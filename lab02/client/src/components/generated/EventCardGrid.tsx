import type { CampusEvent } from '../../types/event';
import type { BoardViewMode } from './EventFilterBar';

interface EventCardGridProps {
  events: CampusEvent[];
  loading: boolean;
  editingId: number | null;
  rsvpLoadingId: number | null;
  viewMode: BoardViewMode;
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

export function EventCardGrid({
  events,
  loading,
  editingId,
  rsvpLoadingId,
  viewMode,
  onViewDetails,
  onEdit,
  onDelete,
  onRsvp,
}: EventCardGridProps) {
  if (loading) {
    return (
      <div className="status-text card" role="status" aria-live="polite">
        Loading events...
      </div>
    );
  }

  if (events.length === 0) {
    return (
      <div className="empty-state card">
        <p>No events yet. Create the first event!</p>
      </div>
    );
  }

  return (
    <div className={viewMode === 'grid' ? 'event-grid' : 'event-list'}>
      {events.map((ev) => {
        const isFull = ev.registeredCount >= ev.capacity;
        const fillPercent = Math.min(
          100,
          Math.round((ev.registeredCount / Math.max(ev.capacity, 1)) * 100)
        );

        return (
          <article
            key={ev.id}
            className={`event-card card ${editingId === ev.id ? 'is-editing' : ''}`}
          >
            <div className="event-card-header">
              <span className={`badge badge-${ev.category.toLowerCase()}`}>
                {ev.category}
              </span>
              <span className="event-capacity">
                {ev.registeredCount} / {ev.capacity} seats{isFull ? ' (Full)' : ''}
              </span>
            </div>

            <h3 className="event-card-title">
              <button
                type="button"
                className="event-title-btn"
                onClick={() => onViewDetails(ev)}
              >
                {ev.title}
              </button>
            </h3>

            <div className="event-meta">
              <span>
                <span aria-hidden="true">📅 </span>
                {formatDate(ev.eventDate)}
              </span>
              <span>
                <span aria-hidden="true">📍 </span>
                {ev.location}
              </span>
            </div>

            <div
              className="seat-meter"
              role="progressbar"
              aria-label={`Seat occupancy for ${ev.title}`}
              aria-valuenow={ev.registeredCount}
              aria-valuemin={0}
              aria-valuemax={ev.capacity}
            >
              <div
                className={`seat-meter-fill ${isFull ? 'is-full' : ''}`}
                style={{ width: `${fillPercent}%` }}
              />
            </div>

            {ev.description && (
              <p className="event-description">{ev.description}</p>
            )}

            <div className="event-actions">
              <button
                type="button"
                className="btn btn-primary"
                disabled={rsvpLoadingId === ev.id || isFull}
                onClick={() => onRsvp(ev, 'register')}
              >
                {isFull ? 'Full' : 'RSVP'}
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
        );
      })}
    </div>
  );
}
