import { sendDatabaseError } from './errors.js';
import { getNodeConfig, requestSamplingInterval } from '../services/configService.js';
import { parseSamplingRequest } from '../services/configRequest.js';
import {
  getSensorNode,
  listSensorNodes,
  registerSensorNode,
  removeSensorNode,
  updateSensorNode,
} from '../services/nodeService.js';
import {
  getLatestMeasurement,
  getMeasurementHistory,
} from '../services/measurementService.js';

export function createNodesController({ pool, mqtt }) {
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

    async create(req, res) {
      try {
        const result = await registerSensorNode(pool, req.body, mqtt);
        if (!result.ok) {
          res.status(result.status ?? 400).json({ error: result.error });
          return;
        }
        res.status(201).json(result.node);
      } catch (err) {
        sendDatabaseError(res, err);
      }
    },

    async remove(req, res) {
      try {
        const result = await removeSensorNode(pool, req.params.id, mqtt);
        if (!result.ok) {
          res.status(result.status ?? 400).json({ error: result.error });
          return;
        }
        res.json({ id: result.node.id, removed: true });
      } catch (err) {
        sendDatabaseError(res, err);
      }
    },

    async update(req, res) {
      try {
        const result = await updateSensorNode(pool, req.params.id, req.body, mqtt);
        if (!result.ok) {
          res.status(result.status ?? 400).json({ error: result.error });
          return;
        }
        res.json(result.node);
      } catch (err) {
        sendDatabaseError(res, err);
      }
    },

    async getConfig(req, res) {
      try {
        const result = await getNodeConfig(pool, req.params.id);
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }
        res.json(result.config);
      } catch (err) {
        sendDatabaseError(res, err);
      }
    },

    async updateConfig(req, res) {
      const parsed = parseSamplingRequest(req.body);
      if (!parsed.ok) {
        res.status(400).json({ error: parsed.error });
        return;
      }
      try {
        const result = await requestSamplingInterval(pool, mqtt, req.params.id, {
          intervalSec: parsed.intervalSec,
          samplingMode: parsed.samplingMode,
        });
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }
        res.json(result.config);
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
