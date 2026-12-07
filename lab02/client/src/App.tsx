import { useEffect, useState } from 'react';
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
import { EventList } from './components/EventList';
import { EVENT_CATEGORIES, type CampusEvent, type EventPayload } from './types/event';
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
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailEvent, setDetailEvent] = useState<CampusEvent | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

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
        setEvents((prev) => prev.map((ev) => (ev.id === updated.id ? updated : ev)));
        setEditingEvent(null);
      } else {
        const created = await createEvent(payload);
        setEvents((prev) => [created, ...prev]);
      }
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

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>Campus Event Board</h1>
          <p className="subtitle">
            Browse upcoming campus events or publish and manage your own.
          </p>
        </div>
        <span className="event-count">{events.length} events</span>
      </header>

      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}

      <main className="layout">
        <section>
          <EventForm
            editingEvent={editingEvent}
            submitting={submitting}
            onSubmit={handleSubmit}
            onCancelEdit={() => setEditingEvent(null)}
          />
        </section>

        <section>
          <div className="filter-bar card" role="search" aria-label="Filter events">
            <label className="filter-field">
              <span>Search</span>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title or location..."
              />
            </label>
            <label className="filter-field">
              <span>Category</span>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
              >
                <option value="">All categories</option>
                {EVENT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <EventList
            events={events}
            loading={loading}
            editingId={editingEvent?.id ?? null}
            rsvpLoadingId={rsvpLoadingId}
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
