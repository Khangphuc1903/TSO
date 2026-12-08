import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { app } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';

describe('Security hardening (Lab 07)', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('allows configured CORS origin and blocks untrusted origins', async () => {
    const allowedRes = await request(app)
      .get('/api/health')
      .set('Origin', 'http://localhost:5173');
    expect(allowedRes.status).toBe(200);
    expect(allowedRes.headers['access-control-allow-origin']).toBe('http://localhost:5173');

    const blockedRes = await request(app)
      .get('/api/health')
      .set('Origin', 'https://evil.example.com');
    expect(blockedRes.status).toBe(200);
    expect(blockedRes.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('sets security headers and disables x-powered-by', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
  });

  it('rejects oversized capacity values with 400 instead of 500 Int overflow', async () => {
    const res = await request(app).post('/api/events').send({
      title: 'Overflow Test',
      location: 'Room A101',
      eventDate: '2026-12-20T10:00:00.000Z',
      capacity: 99999999999,
      category: 'Workshop',
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Capacity must be 10000 or fewer');
  });

  it('rejects oversized search query strings with 400', async () => {
    const longQuery = 'a'.repeat(101);
    const res = await request(app).get(`/api/events?q=${longQuery}`);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Search query must be 100 characters or fewer');
  });

  it('returns 400 on malformed JSON instead of 500', async () => {
    const res = await request(app)
      .post('/api/events')
      .set('Content-Type', 'application/json')
      .send('{"title": bad}');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Invalid JSON payload' });
  });
});
