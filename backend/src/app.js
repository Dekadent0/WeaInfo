import express from 'express';
import { createApiRouter } from './routes/api.js';

function asyncMiddleware(middleware) {
  return (req, res, next) => {
    Promise.resolve(middleware(req, res, next)).catch((err) => {
      if (!res.headersSent) next(err);
    });
  };
}

export function createApp({ pool, mqtt, authorize }) {
  if (typeof authorize !== 'function') {
    throw new Error('Authorization middleware is required.');
  }

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json());

  app.get('/', (req, res) => {
    res.json({
      name: 'Weather IoT backend',
    });
  });

  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use('/api', asyncMiddleware(authorize));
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
