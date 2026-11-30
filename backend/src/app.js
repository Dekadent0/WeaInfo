import express from 'express';
import { createApiRouter } from './routes/api.js';

export function createApp({ pool, mqtt }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json());

  app.get('/', (req, res) => {
    res.json({
      name: 'Weather IoT backend',
      health: '/api/health',
    });
  });

  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use('/api', createApiRouter({ pool, mqtt }));

  app.use((req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  app.use((err, req, res, next) => {
    console.error(err);
    if (res.headersSent) {
      next(err);
      return;
    }
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
