import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { app } from './index.js';
import { prisma } from './lib/prisma.js';

let server: http.Server;
let baseUrl = '';
let createdId = 0;

before(async () => {
  await prisma.$connect();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await prisma.$disconnect();
});

describe('Events CRUD API', () => {
  it('GET /api/health returns ok', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as { status: string };
    assert.equal(body.status, 'ok');
  });

  it('POST /api/events returns 400 with { error } on empty title', async () => {
    const res = await fetch(`${baseUrl}/api/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: '   ',
        location: 'Room B204',
        eventDate: '2026-12-20T10:00:00.000Z',
        capacity: 50,
        category: 'Workshop',
      }),
    });
    assert.equal(res.status, 400);
    const body = (await res.json()) as { error: string };
    assert.equal(body.error, 'Title is required');
  });

  it('POST /api/events creates an event (201)', async () => {
    const res = await fetch(`${baseUrl}/api/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'AI Agents Workshop',
        description: 'Hands-on session',
        location: 'Room B204',
        eventDate: '2026-12-20T10:00:00.000Z',
        capacity: 50,
        category: 'Workshop',
      }),
    });
    assert.equal(res.status, 201);
    const body = (await res.json()) as { id: number; title: string; location: string };
    assert.ok(body.id > 0);
    assert.equal(body.title, 'AI Agents Workshop');
    assert.equal(body.location, 'Room B204');
    createdId = body.id;
  });

  it('GET /api/events lists created event (200)', async () => {
    const res = await fetch(`${baseUrl}/api/events`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as Array<{ id: number }>;
    assert.ok(body.some((ev) => ev.id === createdId));
  });

  it('GET /api/events/:id returns single event with description and timestamps (200)', async () => {
    const res = await fetch(`${baseUrl}/api/events/${createdId}`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      id: number;
      title: string;
      description: string;
      createdAt: string;
      updatedAt: string;
    };
    assert.equal(body.id, createdId);
    assert.equal(body.title, 'AI Agents Workshop');
    assert.equal(body.description, 'Hands-on session');
    assert.ok(body.createdAt);
    assert.ok(body.updatedAt);
  });

  it('GET /api/events/9999 returns 404 when event does not exist', async () => {
    const res = await fetch(`${baseUrl}/api/events/9999`);
    assert.equal(res.status, 404);
    const body = (await res.json()) as { error: string };
    assert.equal(body.error, 'Event not found');
  });

  it('PUT /api/events/:id updates event (200)', async () => {
    const res = await fetch(`${baseUrl}/api/events/${createdId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'AI Agents Workshop',
        description: 'Updated agenda',
        location: 'Auditorium A',
        eventDate: '2026-12-20T10:00:00.000Z',
        capacity: 80,
        category: 'Workshop',
      }),
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as { location: string; capacity: number };
    assert.equal(body.location, 'Auditorium A');
    assert.equal(body.capacity, 80);
  });

  it('DELETE /api/events/:id deletes event and subsequent GET returns 404', async () => {
    const delRes = await fetch(`${baseUrl}/api/events/${createdId}`, {
      method: 'DELETE',
    });
    assert.equal(delRes.status, 200);

    const getRes = await fetch(`${baseUrl}/api/events/${createdId}`);
    assert.equal(getRes.status, 404);
    const body = (await getRes.json()) as { error: string };
    assert.equal(body.error, 'Event not found');
  });
});
