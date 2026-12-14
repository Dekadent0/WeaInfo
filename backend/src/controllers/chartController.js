import { sendDatabaseError } from './errors.js';
import { getMeasurementChart } from '../services/chartService.js';

export function createChartController({ pool }) {
  return {
    async getChart(req, res) {
      try {
        const result = await getMeasurementChart(pool, req.query);
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }
        res.json(result.chart);
      } catch (err) {
        sendDatabaseError(res, err);
      }
    },
  };
}
