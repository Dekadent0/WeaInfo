import { listNodeIds } from '../repositories/nodeRepository.js';
import {
  countMeasurements,
  forEachMeasurementBatch,
} from '../repositories/measurementRepository.js';
import { buildExportFilename, CSV_HEADER, formatCsvRow } from './csv.js';
import { parseExportQuery } from './exportQuery.js';

export async function openMeasurementExport(pool, query) {
  const parsed = parseExportQuery(query);
  if (!parsed.ok) return parsed;

  const known = new Set(await listNodeIds(pool));
  const unknown = parsed.nodeIds.find((id) => !known.has(id));
  if (unknown) {
    return { ok: false, status: 400, error: `Unknown node identifier "${unknown}".` };
  }

  const count = await countMeasurements(pool, parsed);
  if (count === 0) {
    return {
      ok: false,
      status: 404,
      error: 'No measurements match the selected filters.',
    };
  }

  return {
    ok: true,
    filename: buildExportFilename(parsed),
    count,
    filter: parsed,
  };
}

export async function writeMeasurementExport(pool, filter, write) {
  await write(`${CSV_HEADER}\n`);
  await forEachMeasurementBatch(pool, filter, async (rows) => {
    for (const row of rows) {
      await write(`${formatCsvRow(row)}\n`);
    }
  });
}
