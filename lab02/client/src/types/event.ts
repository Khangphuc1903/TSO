export const EVENT_CATEGORIES = ['Workshop', 'Seminar', 'Social', 'Club'] as const;

export type EventCategory = (typeof EVENT_CATEGORIES)[number];

export interface CampusEvent {
  id: number;
  title: string;
  description: string;
  location: string;
  eventDate: string;
  capacity: number;
  registeredCount: number;
  category: EventCategory;
  createdAt: string;
  updatedAt: string;
}

export interface EventPayload {
  title: string;
  description: string;
  location: string;
  eventDate: string;
  capacity: number;
  category: EventCategory;
}
