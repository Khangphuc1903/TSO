import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import { eventsRouter } from './routes/events.js';

export const app = express();
const port = Number(process.env.PORT ?? 3001);

app.use(cors());
app.use(express.json());

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok' });
});

app.use('/api/events', eventsRouter);

app.use((_req: Request, res: Response) => {
  res.status(404).json({ error: 'Route not found' });
});

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

const isTest = process.env.NODE_ENV === 'test' || process.argv.some((arg) => arg.includes('.test.'));
if (!isTest) {
  app.listen(port, () => {
    console.log(`Server listening on http://localhost:${port}`);
  });
}
