import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';

describe('US-06: Filter and search events API', () => {
  beforeEach(async () => {
    await prisma.event.deleteMany();
    await prisma.event.createMany({
      data: [
        {
          title: 'AI Agents Workshop',
          description: 'Build agents with TypeScript',
          location: 'Room B204',
          eventDate: new Date('2026-12-20T10:00:00.000Z'),
          capacity: 50,
          category: 'Workshop',
        },
        {
          title: 'Cloud Architecture Seminar',
          description: 'Scaling backend services',
          location: 'Auditorium A',
          eventDate: new Date('2026-12-21T14:00:00.000Z'),
          capacity: 120,
          category: 'Seminar',
        },
        {
          title: 'AI Ethics Seminar',
          description: 'Panel discussion',
          location: 'Room C101',
          eventDate: new Date('2026-12-22T09:00:00.000Z'),
          capacity: 80,
          category: 'Seminar',
        },
        {
          title: 'Robotics Club Meetup',
          description: 'Weekly build night',
          location: 'Auditorium B',
          eventDate: new Date('2026-12-23T18:00:00.000Z'),
          capacity: 40,
          category: 'Club',
        },
      ],
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('filters events by category query param', async () => {
    const res = await request(app).get('/api/events?category=Workshop');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].title).toBe('AI Agents Workshop');
    expect(res.body[0].category).toBe('Workshop');
  });

  it('searches events by keyword in title or location (case-insensitive)', async () => {
    const res = await request(app).get('/api/events?q=auditorium');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    const titles = res.body.map((ev: { title: string }) => ev.title);
    expect(titles).toEqual(['Cloud Architecture Seminar', 'Robotics Club Meetup']);
  });

  it('combines category and keyword search filters', async () => {
    const res = await request(app).get('/api/events?category=Seminar&q=ai');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].title).toBe('AI Ethics Seminar');
  });

  it('returns 400 when category filter is invalid', async () => {
    const res = await request(app).get('/api/events?category=InvalidCategory');
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/category/i);
  });
});
