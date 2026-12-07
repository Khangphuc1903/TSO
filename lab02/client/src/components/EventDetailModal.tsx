import { useEffect, useRef } from 'react';
import type { CampusEvent } from '../types/event';

interface EventDetailModalProps {
  event: CampusEvent | null;
  loading: boolean;
  error: string | null;
  isOpen: boolean;
  onClose: () => void;
}

function formatDateTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function EventDetailModal({
  event,
  loading,
  error,
  isOpen,
  onClose,
}: EventDetailModalProps) {
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    closeButtonRef.current?.focus();

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="modal-dialog card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="event-detail-title"
      >
        <div className="modal-header">
          <h2 id="event-detail-title">
            {loading ? 'Loading Event...' : event ? event.title : 'Event Details'}
          </h2>
          <button
            ref={closeButtonRef}
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onClose}
            aria-label="Close event details"
          >
            Close
          </button>
        </div>

        {loading && <p className="status-text">Fetching event details...</p>}

        {!loading && error && (
          <div className="error-banner" role="alert">
            {error}
          </div>
        )}

        {!loading && !error && event && (
          <div className="modal-body">
            <div className="event-card-header">
              <span className={`badge badge-${event.category.toLowerCase()}`}>
                {event.category}
              </span>
              <span className="event-capacity">
                {event.registeredCount} / {event.capacity} seats
              </span>
            </div>

            <dl className="detail-grid">
              <div>
                <dt>Date &amp; Time</dt>
                <dd>{formatDateTime(event.eventDate)}</dd>
              </div>
              <div>
                <dt>Location</dt>
                <dd>{event.location}</dd>
              </div>
              <div>
                <dt>Created</dt>
                <dd>{formatDateTime(event.createdAt)}</dd>
              </div>
              <div>
                <dt>Last Updated</dt>
                <dd>{formatDateTime(event.updatedAt)}</dd>
              </div>
            </dl>

            <div className="detail-description">
              <h3>Description</h3>
              <p>{event.description ? event.description : 'No description provided.'}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
