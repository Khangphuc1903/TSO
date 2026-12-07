import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';

describe('Events CRUD API', () => {
  beforeEach(async () => {
    await prisma.event.deleteMany();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('GET /api/health returns ok', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('POST /api/events returns 400 with { error } on empty title', async () => {
    const res = await request(app).post('/api/events').send({
      title: '   ',
      location: 'Room B204',
      eventDate: '2026-12-20T10:00:00.000Z',
      capacity: 50,
      category: 'Workshop',
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Title is required');
  });

  it('POST /api/events creates an event (201)', async () => {
    const res = await request(app).post('/api/events').send({
      title: 'AI Agents Workshop',
      description: 'Hands-on session',
      location: 'Room B204',
      eventDate: '2026-12-20T10:00:00.000Z',
      capacity: 50,
      category: 'Workshop',
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      id: expect.any(Number),
      title: 'AI Agents Workshop',
      location: 'Room B204',
      capacity: 50,
      category: 'Workshop',
    });
  });

  it('GET /api/events lists created event (200)', async () => {
    const created = await prisma.event.create({
      data: {
        title: 'AI Agents Workshop',
        description: 'Hands-on session',
        location: 'Room B204',
        eventDate: new Date('2026-12-20T10:00:00.000Z'),
        capacity: 50,
        category: 'Workshop',
      },
    });

    const res = await request(app).get('/api/events');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].id).toBe(created.id);
  });

  it('GET /api/events/:id returns single event with description and timestamps (200)', async () => {
    const created = await prisma.event.create({
      data: {
        title: 'AI Agents Workshop',
        description: 'Hands-on session',
        location: 'Room B204',
        eventDate: new Date('2026-12-20T10:00:00.000Z'),
        capacity: 50,
        category: 'Workshop',
      },
    });

    const res = await request(app).get(`/api/events/${created.id}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: created.id,
      title: 'AI Agents Workshop',
      description: 'Hands-on session',
    });
    expect(typeof res.body.createdAt).toBe('string');
    expect(Number.isNaN(Date.parse(res.body.createdAt))).toBe(false);
    expect(typeof res.body.updatedAt).toBe('string');
    expect(Number.isNaN(Date.parse(res.body.updatedAt))).toBe(false);
  });

  it('GET /api/events/9999 returns 404 when event does not exist', async () => {
    const res = await request(app).get('/api/events/9999');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Event not found' });
  });

  it('PUT /api/events/:id updates event (200)', async () => {
    const created = await prisma.event.create({
      data: {
        title: 'AI Agents Workshop',
        description: 'Hands-on session',
        location: 'Room B204',
        eventDate: new Date('2026-12-20T10:00:00.000Z'),
        capacity: 50,
        category: 'Workshop',
      },
    });

    const res = await request(app).put(`/api/events/${created.id}`).send({
      title: 'AI Agents Workshop',
      description: 'Updated agenda',
      location: 'Auditorium A',
      eventDate: '2026-12-20T10:00:00.000Z',
      capacity: 80,
      category: 'Workshop',
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      location: 'Auditorium A',
      capacity: 80,
      description: 'Updated agenda',
    });
  });

  it('DELETE /api/events/:id deletes event and subsequent GET returns 404', async () => {
    const created = await prisma.event.create({
      data: {
        title: 'AI Agents Workshop',
        description: 'Hands-on session',
        location: 'Room B204',
        eventDate: new Date('2026-12-20T10:00:00.000Z'),
        capacity: 50,
        category: 'Workshop',
      },
    });

    const delRes = await request(app).delete(`/api/events/${created.id}`);
    expect(delRes.status).toBe(200);
    expect(delRes.body).toEqual({ deleted: true, id: created.id });

    const getRes = await request(app).get(`/api/events/${created.id}`);
    expect(getRes.status).toBe(404);
    expect(getRes.body).toEqual({ error: 'Event not found' });
  });

  it('POST /api/events returns 400 when capacity is zero or negative', async () => {
    const res = await request(app).post('/api/events').send({
      title: 'Invalid Capacity Event',
      location: 'Room B204',
      eventDate: '2026-12-20T10:00:00.000Z',
      capacity: 0,
      category: 'Workshop',
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/capacity/i);
  });

  it('GET /api/events/abc returns 400 on invalid event id', async () => {
    const res = await request(app).get('/api/events/abc');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Invalid event id' });
  });

  it('PUT /api/events/9999 returns 404 when event does not exist', async () => {
    const res = await request(app).put('/api/events/9999').send({
      title: 'Missing Event',
      location: 'Auditorium A',
      eventDate: '2026-12-20T10:00:00.000Z',
      capacity: 30,
      category: 'Seminar',
    });
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Event not found' });
  });

  it('DELETE /api/events/9999 returns 404 when event does not exist', async () => {
    const res = await request(app).delete('/api/events/9999');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Event not found' });
  });
});
