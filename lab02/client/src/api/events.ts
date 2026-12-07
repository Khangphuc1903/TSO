import type { CampusEvent, EventPayload } from '../types/event';

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? '';

async function handleResponse<T>(res: Response): Promise<T> {
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error ?? `Request failed with status ${res.status}`);
  }
  return data;
}

export interface EventFilterParams {
  category?: string;
  q?: string;
}

export async function fetchEvents(filters?: EventFilterParams): Promise<CampusEvent[]> {
  const params = new URLSearchParams();
  if (filters?.category) params.set('category', filters.category);
  if (filters?.q?.trim()) params.set('q', filters.q.trim());
  const query = params.toString();
  const res = await fetch(`${API_BASE}/api/events${query ? `?${query}` : ''}`);
  return handleResponse<CampusEvent[]>(res);
}

export async function fetchEventById(id: number): Promise<CampusEvent> {
  const res = await fetch(`${API_BASE}/api/events/${id}`);
  return handleResponse<CampusEvent>(res);
}

export async function createEvent(payload: EventPayload): Promise<CampusEvent> {
  const res = await fetch(`${API_BASE}/api/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleResponse<CampusEvent>(res);
}

export async function updateEvent(id: number, payload: EventPayload): Promise<CampusEvent> {
  const res = await fetch(`${API_BASE}/api/events/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleResponse<CampusEvent>(res);
}

export async function deleteEvent(id: number): Promise<void> {
  const res = await fetch(`${API_BASE}/api/events/${id}`, {
    method: 'DELETE',
  });
  await handleResponse<{ deleted: boolean; id: number }>(res);
}

export async function rsvpEvent(
  id: number,
  action: 'register' | 'cancel' = 'register',
): Promise<CampusEvent> {
  const res = await fetch(`${API_BASE}/api/events/${id}/rsvp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action }),
  });
  return handleResponse<CampusEvent>(res);
}
