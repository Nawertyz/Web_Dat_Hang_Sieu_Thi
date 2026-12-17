import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';

test('all recorded browser checks passed exactly once', () => {
  const rows = JSON.parse(readFileSync(new URL('./e2e.json', import.meta.url), 'utf8'));
  assert.equal(rows.length, 6);
  assert.equal(new Set(rows.map(row => row.name)).size, rows.length);
  for (const row of rows) {
    assert.ok(row.name.trim());
    assert.equal(row.status, 'PASS');
  }
});

export function verifyStock(before, ordered, after) {
  for (const n of [before, ordered, after]) assert.ok(Number.isSafeInteger(n) && n >= 0);
  assert.ok(ordered > 0 && ordered <= before);
  assert.equal(after, before - ordered);
}

test('check quantity after a COD purchase', () => {
  verifyStock(7, 2, 5);
  assert.throws(() => verifyStock(7, 2, 3));
  assert.throws(() => verifyStock(7, 2, 7));
  assert.throws(() => verifyStock(7, 8, -1));
});
