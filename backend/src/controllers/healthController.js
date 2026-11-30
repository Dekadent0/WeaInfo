import { getHealth } from '../services/healthService.js';

export function createHealthController({ pool, mqtt }) {
  return {
    async getHealthStatus(req, res) {
      const health = await getHealth(pool, mqtt);
      res.status(health.httpStatus).json(health.body);
    },
  };
}
