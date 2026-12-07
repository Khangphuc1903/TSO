import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';

describe('US-07: Student RSVP / seat counter API', () => {
  beforeEach(async () => {
    await prisma.event.deleteMany();
  });

  afterAll(async () => {
    await prisma.event.deleteMany();
    await prisma.$disconnect();
  });

  it('increments registeredCount up to capacity and returns 409 when full', async () => {
    const created = await prisma.event.create({
      data: {
        title: 'Small Study Group',
        description: 'Limited seats',
        location: 'Room A101',
        eventDate: new Date('2026-12-24T10:00:00.000Z'),
        capacity: 2,
        category: 'Club',
      },
    });

    const first = await request(app)
      .post(`/api/events/${created.id}/rsvp`)
      .send({ action: 'register' });
    expect(first.status).toBe(200);
    expect(first.body.registeredCount).toBe(1);

    const second = await request(app)
      .post(`/api/events/${created.id}/rsvp`)
      .send({ action: 'register' });
    expect(second.status).toBe(200);
    expect(second.body.registeredCount).toBe(2);

    const full = await request(app)
      .post(`/api/events/${created.id}/rsvp`)
      .send({ action: 'register' });
    expect(full.status).toBe(409);
    expect(full.body.error).toBe('Event is at full capacity');
  });

  it('cancels an RSVP and returns 400 when registeredCount is already 0', async () => {
    const created = await prisma.event.create({
      data: {
        title: 'AI Lab Session',
        description: '',
        location: 'Lab 2',
        eventDate: new Date('2026-12-24T14:00:00.000Z'),
        capacity: 10,
        registeredCount: 1,
        category: 'Workshop',
      },
    });

    const cancelled = await request(app)
      .post(`/api/events/${created.id}/rsvp`)
      .send({ action: 'cancel' });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.registeredCount).toBe(0);

    const emptyCancel = await request(app)
      .post(`/api/events/${created.id}/rsvp`)
      .send({ action: 'cancel' });
    expect(emptyCancel.status).toBe(400);
    expect(emptyCancel.body.error).toBe('No registrations to cancel');
  });

  it('returns 404 for unknown event and 400 for invalid id or action', async () => {
    const notFound = await request(app)
      .post('/api/events/9999/rsvp')
      .send({ action: 'register' });
    expect(notFound.status).toBe(404);
    expect(notFound.body.error).toBe('Event not found');

    const badId = await request(app)
      .post('/api/events/abc/rsvp')
      .send({ action: 'register' });
    expect(badId.status).toBe(400);

    const created = await prisma.event.create({
      data: {
        title: 'Seminar',
        description: '',
        location: 'Hall B',
        eventDate: new Date('2026-12-26T10:00:00.000Z'),
        capacity: 50,
        category: 'Seminar',
      },
    });

    const badAction = await request(app)
      .post(`/api/events/${created.id}/rsvp`)
      .send({ action: 'invalid' });
    expect(badAction.status).toBe(400);
  });

  it('rejects PUT /api/events/:id when new capacity is below registeredCount', async () => {
    const created = await prisma.event.create({
      data: {
        title: 'Popular Talk',
        description: '',
        location: 'Auditorium',
        eventDate: new Date('2026-12-27T10:00:00.000Z'),
        capacity: 10,
        registeredCount: 5,
        category: 'Seminar',
      },
    });

    const res = await request(app)
      .put(`/api/events/${created.id}`)
      .send({
        title: 'Popular Talk',
        description: '',
        location: 'Auditorium',
        eventDate: '2026-12-27T10:00:00.000Z',
        capacity: 3,
        category: 'Seminar',
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Capacity cannot be less than current registered count');
  });
});
