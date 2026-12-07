import type { CampusEvent } from '../../types/event';

interface BoardHeaderProps {
  events: CampusEvent[];
  onCreateClick: () => void;
}

export function BoardHeader({ events, onCreateClick }: BoardHeaderProps) {
  const totalSeats = events.reduce((sum, ev) => sum + ev.capacity, 0);
  const totalRsvps = events.reduce((sum, ev) => sum + ev.registeredCount, 0);

  return (
    <header className="board-header card">
      <div className="board-header-copy">
        <span className="board-eyebrow">University Campus Hub</span>
        <h1>Campus Event Board</h1>
        <p className="subtitle">
          Discover upcoming workshops, seminars, and club activities across campus.
        </p>
      </div>

      <div className="board-header-actions">
        <div className="board-stats" aria-label="Event summary">
          <span className="stat-pill">
            <strong>{events.length}</strong> {events.length === 1 ? 'event' : 'events'}
          </span>
          <span className="stat-pill stat-pill-accent">
            <strong>{totalRsvps}</strong> / {totalSeats} seats filled
          </span>
        </div>
        <button
          type="button"
          className="btn btn-accent mobile-create-btn"
          onClick={onCreateClick}
        >
          + Create Event
        </button>
      </div>
    </header>
  );
}
