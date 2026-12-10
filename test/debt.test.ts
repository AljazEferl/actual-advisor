import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareStrategies, orderDebts, simulate } from '../src/domain/debt.ts';
import type { Debt } from '../src/domain/types.ts';

const debts: Debt[] = [
  { id: 'cc', name: 'Kreditna kartica', balance: 120_000, apr: 19.9, minPayment: 4_000 },
  { id: 'limit', name: 'Limit', balance: 80_000, apr: 12, minPayment: 3_000 },
  { id: 'car', name: 'Kredit za avto', balance: 640_000, apr: 5.9, minPayment: 21_000 },
];

test('avalanche orders by interest, snowball by balance', () => {
  assert.deepEqual(orderDebts(debts, 'avalanche').map((d) => d.id), ['cc', 'limit', 'car']);
  assert.deepEqual(orderDebts(debts, 'snowball').map((d) => d.id), ['limit', 'cc', 'car']);
});

test('extra money shortens payoff and cuts interest', () => {
  const base = simulate(debts, 0, 'avalanche');
  const extra = simulate(debts, 15_000, 'avalanche');
  assert.ok(!base.never && !extra.never);
  assert.ok(extra.months < base.months);
  assert.ok(extra.totalInterest < base.totalInterest);
  assert.equal(extra.payoffOrder.length, 3);
});

test('avalanche never pays more interest than snowball', () => {
  for (const extra of [0, 5_000, 15_000, 30_000]) {
    const c = compareStrategies(debts, extra);
    assert.ok(c.avalanche.totalInterest <= c.snowball.totalInterest, `extra=${extra}`);
  }
});

test('total paid = principal + interest', () => {
  const r = simulate(debts, 10_000, 'snowball');
  const principal = debts.reduce((s, d) => s + d.balance, 0);
  assert.equal(r.totalPaid, principal + r.totalInterest);
});

test('detects debt that never gets paid off', () => {
  const r = simulate([{ id: 'x', name: 'X', balance: 1_000_000, apr: 30, minPayment: 1_000 }], 0, 'avalanche');
  assert.equal(r.never, true);
});

test('single debt matches annuity math within a cent per month', () => {
  // 1.000 € at 12 % with 100 €/month → 11 months (10 full + remainder), interest ≈ 58 €.
  const r = simulate([{ id: 'a', name: 'A', balance: 100_000, apr: 12, minPayment: 10_000 }], 0, 'avalanche');
  assert.equal(r.months, 11);
  assert.ok(Math.abs(r.totalInterest - 5_800) < 100, String(r.totalInterest));
});
