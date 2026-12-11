import assert from 'node:assert/strict';
import test from 'node:test';
import { WEEKDAY_LABELS, buildMonthCells, mondayIndex } from './calendar.js';

test('starts the calendar week on Monday', () => {
  assert.equal(WEEKDAY_LABELS[0], 'Mo');
  assert.equal(WEEKDAY_LABELS[6], 'Su');
  assert.equal(mondayIndex(new Date(2026, 11, 7)), 0);

  const cells = buildMonthCells(2026, 11);
  const firstOfMonth = cells.findIndex((day) => day === 1);
  assert.equal(firstOfMonth, mondayIndex(new Date(2026, 11, 1)));
  assert.equal(cells.length % 7, 0);
  assert.equal(cells.filter((day) => day != null).length, 31);
});
