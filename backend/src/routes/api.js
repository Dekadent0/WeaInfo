import { Router } from 'express';
import { createChartController } from '../controllers/chartController.js';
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
  const nodes = createNodesController({ pool, mqtt });
  const measurementExport = createExportController({ pool });
  const chart = createChartController({ pool });

  router.get('/access', (req, res) => {
    res.json({ authorized: true });
  });
  router.get('/health', asyncRoute((req, res) => health.getHealthStatus(req, res)));
  router.get('/measurements/export', asyncRoute((req, res) => measurementExport.exportMeasurements(req, res)));
  router.get('/measurements/chart', asyncRoute((req, res) => chart.getChart(req, res)));
  router.get('/nodes', asyncRoute((req, res) => nodes.list(req, res)));
  router.post('/nodes', asyncRoute((req, res) => nodes.create(req, res)));
  router.get('/nodes/:id', asyncRoute((req, res) => nodes.getOne(req, res)));
  router.patch('/nodes/:id', asyncRoute((req, res) => nodes.update(req, res)));
  router.delete('/nodes/:id', asyncRoute((req, res) => nodes.remove(req, res)));
  router.get('/nodes/:id/config', asyncRoute((req, res) => nodes.getConfig(req, res)));
  router.patch('/nodes/:id/config', asyncRoute((req, res) => nodes.updateConfig(req, res)));
  router.get('/nodes/:id/latest', asyncRoute((req, res) => nodes.latest(req, res)));
  router.get('/nodes/:id/measurements', asyncRoute((req, res) => nodes.measurements(req, res)));

  return router;
}
