import { Router } from 'express';
import { databaseState } from '../../database/connect.js';

export const healthRouter = Router();

// Liveness probe for Render. Always 200 while the process is serving requests;
// the database state is reported so a disconnected DB is visible without
// triggering restart loops.
healthRouter.get('/', (_req, res) => {
  res.json({
    data: {
      status: 'ok',
      database: databaseState(),
      uptimeSeconds: Math.round(process.uptime()),
    },
  });
});

// Readiness for uptime monitors: 503 unless the database is connected, so an
// outage alerts without making Render restart a process that is still serving.
healthRouter.get('/ready', (_req, res) => {
  const database = databaseState();
  res.set('Cache-Control', 'no-store');
  res
    .status(database === 'connected' ? 200 : 503)
    .json({ data: { status: database === 'connected' ? 'ready' : 'unavailable', database } });
});
