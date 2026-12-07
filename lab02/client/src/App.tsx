import { useEffect, useState } from 'react';
import {
  createEvent,
  deleteEvent,
  fetchEventById,
  fetchEvents,
  updateEvent,
} from './api/events';
import { EventDetailModal } from './components/EventDetailModal';
import { EventForm } from './components/EventForm';
import { EventList } from './components/EventList';
import type { CampusEvent, EventPayload } from './types/event';
import './App.css';

export function App() {
  const [events, setEvents] = useState<CampusEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingEvent, setEditingEvent] = useState<CampusEvent | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailEvent, setDetailEvent] = useState<CampusEvent | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  async function loadEvents() {
    try {
      setError(null);
      const data = await fetchEvents();
      setEvents(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load events');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadEvents();
  }, []);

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
          <EventList
            events={events}
            loading={loading}
            editingId={editingEvent?.id ?? null}
            onViewDetails={handleViewDetails}
            onEdit={(ev) => setEditingEvent(ev)}
            onDelete={handleDelete}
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
