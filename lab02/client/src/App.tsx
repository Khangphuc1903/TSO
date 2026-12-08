import { useEffect, useRef, useState } from 'react';
import {
  createEvent,
  deleteEvent,
  fetchEventById,
  fetchEvents,
  rsvpEvent,
  updateEvent,
} from './api/events';
import { EventDetailModal } from './components/EventDetailModal';
import { EventForm } from './components/EventForm';
import { BoardHeader } from './components/generated/BoardHeader';
import { EventCardGrid } from './components/generated/EventCardGrid';
import {
  EventFilterBar,
  type BoardViewMode,
} from './components/generated/EventFilterBar';
import type { CampusEvent, EventPayload } from './types/event';
import './styles/tokens.css';
import './App.css';

export function App() {
  const [events, setEvents] = useState<CampusEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingEvent, setEditingEvent] = useState<CampusEvent | null>(null);
  const [rsvpLoadingId, setRsvpLoadingId] = useState<number | null>(null);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<BoardViewMode>('grid');
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailEvent, setDetailEvent] = useState<CampusEvent | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const formSectionRef = useRef<HTMLElement | null>(null);

  async function loadEvents(filters = { category: categoryFilter, q: searchQuery }) {
    try {
      setError(null);
      const data = await fetchEvents(filters);
      setEvents(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load events');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadEvents({ category: categoryFilter, q: searchQuery });
  }, [categoryFilter, searchQuery]);

  async function handleSubmit(payload: EventPayload) {
    setSubmitting(true);
    try {
      if (editingEvent) {
        const updated = await updateEvent(editingEvent.id, payload);
        if (detailEvent?.id === updated.id) {
          setDetailEvent(updated);
        }
        setEditingEvent(null);
      } else {
        await createEvent(payload);
      }
      await loadEvents({ category: categoryFilter, q: searchQuery });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(event: CampusEvent) {
    const confirmed = window.confirm(`Delete "${event.title}"?`);
    if (!confirmed) return;

    try {
      setError(null);
      await deleteEvent(event.id);
      setEvents((prev) => prev.filter((ev) => ev.id !== event.id));
      if (editingEvent?.id === event.id) {
        setEditingEvent(null);
      }
      if (detailEvent?.id === event.id) {
        setDetailOpen(false);
        setDetailEvent(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete event');
    }
  }

  async function handleViewDetails(event: CampusEvent) {
    setDetailOpen(true);
    setDetailEvent(null);
    setDetailError(null);
    setDetailLoading(true);
    try {
      const fullEvent = await fetchEventById(event.id);
      setDetailEvent(fullEvent);
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : 'Failed to load event details');
    } finally {
      setDetailLoading(false);
    }
  }

  function handleCloseDetails() {
    setDetailOpen(false);
    setDetailEvent(null);
    setDetailError(null);
  }

  async function handleRsvp(event: CampusEvent, action: 'register' | 'cancel') {
    try {
      setError(null);
      setRsvpLoadingId(event.id);
      const updated = await rsvpEvent(event.id, action);
      setEvents((prev) => prev.map((ev) => (ev.id === updated.id ? updated : ev)));
      if (detailEvent?.id === updated.id) {
        setDetailEvent(updated);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update RSVP');
    } finally {
      setRsvpLoadingId(null);
    }
  }

  function handleJumpToForm() {
    formSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const titleInput = formSectionRef.current?.querySelector('input');
    titleInput?.focus();
  }

  return (
    <div className="page">
      <a className="skip-link" href="#event-board-main">
        Skip to event board
      </a>

      <BoardHeader events={events} onCreateClick={handleJumpToForm} />

      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}

      <main id="event-board-main" className="layout">
        <section ref={formSectionRef} aria-label="Create or edit event">
          <EventForm
            editingEvent={editingEvent}
            submitting={submitting}
            onSubmit={handleSubmit}
            onCancelEdit={() => setEditingEvent(null)}
          />
        </section>

        <section aria-label="Event listings">
          <EventFilterBar
            searchQuery={searchQuery}
            categoryFilter={categoryFilter}
            viewMode={viewMode}
            onSearchChange={setSearchQuery}
            onCategoryChange={setCategoryFilter}
            onViewModeChange={setViewMode}
            onClearFilters={() => {
              setSearchQuery('');
              setCategoryFilter('');
            }}
          />

          <EventCardGrid
            events={events}
            loading={loading}
            editingId={editingEvent?.id ?? null}
            rsvpLoadingId={rsvpLoadingId}
            viewMode={viewMode}
            onViewDetails={handleViewDetails}
            onEdit={(ev) => setEditingEvent(ev)}
            onDelete={handleDelete}
            onRsvp={handleRsvp}
          />
        </section>
      </main>

      <EventDetailModal
        event={detailEvent}
        loading={detailLoading}
        error={detailError}
        isOpen={detailOpen}
        onClose={handleCloseDetails}
      />
    </div>
  );
}

export default App;
