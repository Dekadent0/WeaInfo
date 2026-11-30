import { sendDatabaseError } from './errors.js';
import { getSensorNode, listSensorNodes } from '../services/nodeService.js';
import {
  getLatestMeasurement,
  getMeasurementHistory,
} from '../services/measurementService.js';

export function createNodesController({ pool }) {
  return {
    async list(req, res) {
      try {
        const nodes = await listSensorNodes(pool);
        res.json({ nodes });
      } catch (err) {
        sendDatabaseError(res, err);
      }
    },

    async getOne(req, res) {
      try {
        const node = await getSensorNode(pool, req.params.id);
        if (!node) {
          res.status(404).json({ error: 'Node not found' });
          return;
        }
        res.json(node);
      } catch (err) {
        sendDatabaseError(res, err);
      }
    },

    async latest(req, res) {
      try {
        const result = await getLatestMeasurement(pool, req.params.id);
        if (result.error === 'not_found') {
          res.status(404).json({ error: 'Node not found' });
          return;
        }
        if (!result.measurement) {
          res.status(204).end();
          return;
        }
        res.json(result.measurement);
      } catch (err) {
        sendDatabaseError(res, err);
      }
    },

    async measurements(req, res) {
      try {
        const result = await getMeasurementHistory(pool, req.params.id, req.query);
        if (result.error === 'invalid_query') {
          res.status(400).json({ error: result.message });
          return;
        }
        if (result.error === 'not_found') {
          res.status(404).json({ error: 'Node not found' });
          return;
        }
        res.json({
          measurements: result.measurements,
          nextCursor: result.nextCursor,
        });
      } catch (err) {
        sendDatabaseError(res, err);
      }
    },
  };
}
