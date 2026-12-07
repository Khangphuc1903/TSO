import { Router, Request, Response, NextFunction } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { createEventSchema, eventQuerySchema, rsvpSchema, updateEventSchema } from '../schemas/event.js';

export const eventsRouter = Router();

function parseEventId(rawId: string): number | null {
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    return null;
  }
  return id;
}

// GET /api/events
eventsRouter.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = eventQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      res.status(400).json({ error: firstIssue?.message ?? 'Invalid query parameters' });
      return;
    }

    const { category, q } = parsed.data;
    const where: Prisma.EventWhereInput = {};
    if (category) {
      where.category = category;
    }
    if (q) {
      where.OR = [
        { title: { contains: q } },
        { location: { contains: q } },
      ];
    }

    const events = await prisma.event.findMany({
      where,
      orderBy: [{ eventDate: 'asc' }, { createdAt: 'desc' }],
    });
    res.json(events);
  } catch (err) {
    next(err);
  }
});

// GET /api/events/:id
eventsRouter.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = parseEventId(String(req.params.id));
    if (id === null) {
      res.status(400).json({ error: 'Invalid event id' });
      return;
    }

    const event = await prisma.event.findUnique({ where: { id } });
    if (!event) {
      res.status(404).json({ error: 'Event not found' });
      return;
    }

    res.json(event);
  } catch (err) {
    next(err);
  }
});

// POST /api/events
eventsRouter.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = createEventSchema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      res.status(400).json({ error: firstIssue?.message ?? 'Invalid event data' });
      return;
    }

    const created = await prisma.event.create({
      data: {
        title: parsed.data.title,
        description: parsed.data.description,
        location: parsed.data.location,
        eventDate: new Date(parsed.data.eventDate),
        capacity: parsed.data.capacity,
        category: parsed.data.category,
      },
    });

    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

// PUT /api/events/:id
eventsRouter.put('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = parseEventId(String(req.params.id));
    if (id === null) {
      res.status(400).json({ error: 'Invalid event id' });
      return;
    }

    const parsed = updateEventSchema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      res.status(400).json({ error: firstIssue?.message ?? 'Invalid event data' });
      return;
    }

    const existing = await prisma.event.findUnique({ where: { id } });
    if (!existing) {
      res.status(404).json({ error: 'Event not found' });
      return;
    }

    if (parsed.data.capacity < existing.registeredCount) {
      res.status(400).json({ error: 'Capacity cannot be less than current registered count' });
      return;
    }

    const updated = await prisma.event.update({
      where: { id },
      data: {
        title: parsed.data.title,
        description: parsed.data.description,
        location: parsed.data.location,
        eventDate: new Date(parsed.data.eventDate),
        capacity: parsed.data.capacity,
        category: parsed.data.category,
      },
    });

    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// DELETE /api/events/:id
eventsRouter.delete('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = parseEventId(String(req.params.id));
    if (id === null) {
      res.status(400).json({ error: 'Invalid event id' });
      return;
    }

    const existing = await prisma.event.findUnique({ where: { id } });
    if (!existing) {
      res.status(404).json({ error: 'Event not found' });
      return;
    }

    await prisma.event.delete({ where: { id } });
    res.json({ deleted: true, id });
  } catch (err) {
    next(err);
  }
});

// POST /api/events/:id/rsvp
eventsRouter.post('/:id/rsvp', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = parseEventId(String(req.params.id));
    if (id === null) {
      res.status(400).json({ error: 'Invalid event id' });
      return;
    }

    const parsed = rsvpSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      res.status(400).json({ error: firstIssue?.message ?? 'Invalid RSVP request' });
      return;
    }

    const existing = await prisma.event.findUnique({ where: { id } });
    if (!existing) {
      res.status(404).json({ error: 'Event not found' });
      return;
    }

    const { action } = parsed.data;
    if (action === 'register') {
      const result = await prisma.event.updateMany({
        where: { id, registeredCount: { lt: existing.capacity } },
        data: { registeredCount: { increment: 1 } },
      });
      if (result.count === 0) {
        res.status(409).json({ error: 'Event is at full capacity' });
        return;
      }
    } else {
      const result = await prisma.event.updateMany({
        where: { id, registeredCount: { gt: 0 } },
        data: { registeredCount: { decrement: 1 } },
      });
      if (result.count === 0) {
        res.status(400).json({ error: 'No registrations to cancel' });
        return;
      }
    }

    const updated = await prisma.event.findUnique({ where: { id } });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});
