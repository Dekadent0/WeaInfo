import { sendDatabaseError } from './errors.js';
import { openMeasurementExport, writeMeasurementExport } from '../services/exportService.js';

function writeChunk(res, chunk) {
  if (res.write(chunk)) return Promise.resolve();
  return new Promise((resolve) => res.once('drain', resolve));
}

export function createExportController({ pool }) {
  return {
    async exportMeasurements(req, res) {
      try {
        const opened = await openMeasurementExport(pool, req.query);
        if (!opened.ok) {
          res.status(opened.status ?? 400).json({ error: opened.error });
          return;
        }

        res.status(200);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${opened.filename}"`);
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');

        await writeMeasurementExport(pool, opened.filter, (chunk) => writeChunk(res, chunk));
        res.end();
      } catch (err) {
        if (res.headersSent) {
          console.error(err);
          res.destroy(err);
          return;
        }
        sendDatabaseError(res, err);
      }
    },
  };
}
