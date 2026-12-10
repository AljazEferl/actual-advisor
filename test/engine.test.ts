import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Engine } from '../src/engine.ts';
import { DemoSource } from '../src/sources/demo.ts';
import { Store } from '../src/store.ts';
import { monthRange, shiftMonth } from '../src/sources/source.ts';

test('month helpers', () => {
  assert.deepEqual(monthRange('2026-02'), { start: '2026-02-01', end: '2026-02-28' });
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
});

test('demo overview end to end, store persists', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'advisor-'));
  try {
    const store = new Store(dir);
    await store.load();
    await store.update((d) => {
      d.debts = [
        { id: 'a-cc', name: 'Kreditna kartica', balance: 0, apr: 19.9, minPayment: 4_000 },
        { id: 'a-limit', name: 'Limit', balance: 0, apr: 12, minPayment: 3_000 },
      ];
    });
    const engine = new Engine(new DemoSource(), store);
    const o = await engine.overview('2026-12');
    assert.equal(o.buckets.income, 240_000);
    // Linked debt balances come from the account
    assert.equal(o.debts.find((d) => d.id === 'a-cc')!.balance, 120_000);
    assert.equal(o.ladder.current.n, 2);
    assert.ok(o.advice.length > 0);
    assert.equal(o.advice[0].tipId, 'baby-steps');

    const again = new Store(dir);
    await again.load();
    assert.equal(again.get().debts.length, 2);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
