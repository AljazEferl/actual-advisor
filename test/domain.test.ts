import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guessBucket, summarizeBuckets } from '../src/domain/buckets.ts';
import { ladder } from '../src/domain/ladder.ts';
import { guessKind, netWorth } from '../src/domain/networth.ts';
import { dpzStatus, fiNumber, inrStatus } from '../src/domain/tax-si.ts';
import { defaultSettings, type Account } from '../src/domain/types.ts';

test('50/30/20 plan and overspend', () => {
  const s = summarizeBuckets({
    month: '2026-12',
    income: 240_000,
    categories: [
      { categoryId: 'a', name: 'Najemnina', group: '', spent: 130_000, bucket: 'needs' },
      { categoryId: 'b', name: 'Restavracije', group: '', spent: 50_000, bucket: 'wants' },
      { categoryId: 'c', name: 'Varčevanje', group: '', spent: 30_000, bucket: 'savings' },
      { categoryId: 'd', name: 'Neznano', group: '', spent: 1_000, bucket: 'ignore' },
    ],
  });
  const needs = s.buckets.find((b) => b.bucket === 'needs')!;
  assert.equal(needs.plan, 120_000);
  assert.equal(needs.over, 10_000);
  assert.equal(s.buckets.find((b) => b.bucket === 'wants')!.over, 0);
  assert.equal(s.buckets.find((b) => b.bucket === 'savings')!.over, 0);
  assert.equal(s.unassigned, 30_000);
  assert.deepEqual(s.unmappedCategories, ['Neznano']);
});

test('bucket and account kind guesses', () => {
  assert.equal(guessBucket('Najemnina'), 'needs');
  assert.equal(guessBucket('Restavracije in dostava'), 'wants');
  assert.equal(guessBucket('Varčevanje'), 'savings');
  assert.equal(guessBucket('Restavracije', 'Potrebe'), 'needs');
  assert.equal(guessBucket('Kredit', 'Prihodnost'), 'savings');
  assert.equal(guessBucket('Hrana', 'Želje'), 'wants');
  assert.equal(guessKind('Modra zavarovalnica', 100), 'pension');
  assert.equal(guessKind('INR', 100), 'inr');
  assert.equal(guessKind('Kreditna kartica', -5), 'debt');
  assert.equal(guessKind('Varčevalni račun', 5), 'savings');
});

test('net worth groups by kind', () => {
  const acc = (kind: Account['kind'], balance: number): Account => ({ id: kind, name: kind, kind, balance, offBudget: false, source: 'demo' });
  const nw = netWorth([acc('checking', 100), acc('savings', 200), acc('pension', 300), acc('inr', 50), acc('investment', 50), acc('debt', -150)]);
  assert.equal(nw.liquid, 300);
  assert.equal(nw.retirement, 300);
  assert.equal(nw.invested, 100);
  assert.equal(nw.debts, -150);
  assert.equal(nw.total, 550);
});

test('DPZ relief: absolute cap vs. 5,844 % of gross (2026)', () => {
  assert.equal(dpzStatus(2026, null, 0).limit, 322_418);
  assert.equal(dpzStatus(2026, 6_000_000, 100_000).limit, 322_418); // 5,844 % of 60k = 3.506 € > cap
  const low = dpzStatus(2026, 3_000_000, 0); // 5,844 % of 30k = 1.753,20 €
  assert.equal(low.limit, 175_320);
  assert.equal(low.basedOnGross, true);
});

test('INR caps: 20k first year, 5k after, 150k total', () => {
  assert.equal(inrStatus(2026, 2026, 0, 0).yearCap, 2_000_000);
  assert.equal(inrStatus(2027, 2026, 100_000, 2_000_000).remainingThisYear, 400_000);
  assert.equal(inrStatus(2040, 2026, 0, 14_900_000).remainingThisYear, 100_000);
});

test('FI number = 25 × yearly spend', () => {
  assert.equal(fiNumber(2_400_000), 60_000_000);
});

test('ladder picks the first unfinished step', () => {
  const nw = { total: 0, liquid: 50_000, retirement: 0, invested: 0, debts: 0, byKind: {} as never };
  const base = { settings: defaultSettings, debts: [], monthlyNeeds: 100_000, monthlyIncome: 200_000, monthlyInvested: 0 };
  assert.equal(ladder({ ...base, netWorth: nw }).current.n, 1);
  const debt = [{ id: 'cc', name: 'CC', balance: 1_000, apr: 19.9, minPayment: 100 }];
  assert.equal(ladder({ ...base, debts: debt, netWorth: { ...nw, liquid: 150_000 } }).current.n, 2);
  assert.equal(ladder({ ...base, netWorth: { ...nw, liquid: 150_000 } }).current.n, 3);
  assert.equal(ladder({ ...base, netWorth: { ...nw, liquid: 700_000 } }).current.n, 4);
});
