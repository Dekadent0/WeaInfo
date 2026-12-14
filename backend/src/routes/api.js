import { Router } from 'express';
import { createExportController } from '../controllers/exportController.js';
import { createHealthController } from '../controllers/healthController.js';
import { createNodesController } from '../controllers/nodesController.js';

function asyncRoute(handler) {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

export function createApiRouter({ pool, mqtt }) {
  const router = Router();
  const health = createHealthController({ pool, mqtt });
  const nodes = createNodesController({ pool });
  const measurementExport = createExportController({ pool });

  router.get('/health', asyncRoute((req, res) => health.getHealthStatus(req, res)));
  router.get('/measurements/export', asyncRoute((req, res) => measurementExport.exportMeasurements(req, res)));
  router.get('/nodes', asyncRoute((req, res) => nodes.list(req, res)));
  // Local development only until authentication middleware protects node changes.
  router.post('/nodes', asyncRoute((req, res) => nodes.create(req, res)));
  router.get('/nodes/:id', asyncRoute((req, res) => nodes.getOne(req, res)));
  router.patch('/nodes/:id', asyncRoute((req, res) => nodes.update(req, res)));
  router.get('/nodes/:id/latest', asyncRoute((req, res) => nodes.latest(req, res)));
  router.get('/nodes/:id/measurements', asyncRoute((req, res) => nodes.measurements(req, res)));

  return router;
}
