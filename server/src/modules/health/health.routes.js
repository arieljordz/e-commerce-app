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
