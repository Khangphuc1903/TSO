import { z } from 'zod';

export const EVENT_CATEGORIES = ['Workshop', 'Seminar', 'Social', 'Club'] as const;

export const createEventSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(120, 'Title must be 120 characters or fewer'),
  description: z.string().trim().max(1000, 'Description must be 1000 characters or fewer').optional().default(''),
  location: z.string().trim().min(1, 'Location is required').max(120, 'Location must be 120 characters or fewer'),
  eventDate: z.string().trim().min(1, 'Event date is required').refine(
    (val) => !Number.isNaN(Date.parse(val)),
    'Event date must be a valid date'
  ),
  capacity: z.coerce
    .number()
    .int('Capacity must be an integer')
    .positive('Capacity must be greater than 0')
    .max(10000, 'Capacity must be 10000 or fewer'),
  category: z.enum(EVENT_CATEGORIES, {
    errorMap: () => ({ message: `Category must be one of: ${EVENT_CATEGORIES.join(', ')}` }),
  }),
});

export const updateEventSchema = createEventSchema;

export const eventQuerySchema = z.object({
  category: z.preprocess(
    (val) => (typeof val === 'string' && val.trim() === '' ? undefined : val),
    z
      .enum(EVENT_CATEGORIES, {
        errorMap: () => ({ message: `Category must be one of: ${EVENT_CATEGORIES.join(', ')}` }),
      })
      .optional(),
  ),
  q: z
    .string()
    .trim()
    .max(100, 'Search query must be 100 characters or fewer')
    .optional()
    .transform((val) => (val && val.length > 0 ? val : undefined)),
});

export const rsvpSchema = z.object({
  action: z
    .enum(['register', 'cancel'], {
      errorMap: () => ({ message: 'Action must be "register" or "cancel"' }),
    })
    .default('register'),
});

export type CreateEventInput = z.infer<typeof createEventSchema>;
export type UpdateEventInput = z.infer<typeof updateEventSchema>;
export type RsvpInput = z.infer<typeof rsvpSchema>;
