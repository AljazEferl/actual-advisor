import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import * as api from '@actual-app/api';
import { applyPlan, RECONCILE_NOTE } from '../src/seed/apply.ts';
import { parsePlan, PlanError } from '../src/seed/plan.ts';

const TODAY = '2026-12-11';

async function loadExample() {
  return parsePlan(JSON.parse(await readFile(new URL('../seed/example.json', import.meta.url), 'utf8')));
}

describe('seed plan validation', () => {
  it('accepts the bundled example', async () => {
    const plan = await loadExample();
    assert.equal(plan.month, '2026-12');
    assert.ok(plan.accounts.length > 0);
  });
  it('rejects money that is not integer cents', () => {
    assert.throws(() => parsePlan({ month: '2026-12', accounts: [{ name: 'A', balance: 12.5 }], groups: [] }), PlanError);
  });
  it('rejects a budget line for an unknown category', () => {
    assert.throws(
      () => parsePlan({ month: '2026-12', accounts: [], groups: [{ name: 'G', categories: ['A'] }], budget: { B: 100 } }),
      /ni na seznamu kategorij/,
    );
  });
  it('rejects a bad month', () => {
    assert.throws(() => parsePlan({ month: '2026-13', accounts: [], groups: [] }), PlanError);
  });
});

describe('seed against a local Actual budget', () => {
  let dir: string;
  const quiet = () => {};

  before(async () => {
    dir = await mkdtemp(join(tmpdir(), 'seed-test-'));
    await api.init({ dataDir: dir });
    await api.runImport('Seed test', async () => {
      // A fresh budget already has the Income group (Income, Starting Balances); add the UI's default expense groups.
      const usual = await api.createCategoryGroup({ name: 'Usual Expenses' });
      for (const n of ['Food', 'General', 'Bills', 'Bills (Flexible)']) await api.createCategory({ name: n, group_id: usual });
      const inv = await api.createCategoryGroup({ name: 'Investments and Savings' });
      await api.createCategory({ name: 'Savings', group_id: inv });
      await api.createAccount({ name: 'Tekoči račun' }, 100000);
    });
  });
  after(async () => {
    await api.shutdown();
    await rm(dir, { recursive: true, force: true });
  });

  const catNames = async () => {
    const groups = await api.getCategoryGroups();
    return Object.fromEntries(groups.map((g) => [g.name, (g.categories ?? []).filter((c) => !c.hidden).map((c) => c.name)]));
  };

  it('dry run writes nothing', async () => {
    const plan = await loadExample();
    const lines: string[] = [];
    const res = await applyPlan(api, plan, { dry: true, log: (l) => lines.push(l), today: TODAY });
    assert.equal(res.toBudget, null);
    assert.equal((await api.getAccounts()).length, 1);
    assert.ok(!('Potrebe' in (await catNames())));
    assert.ok(lines.some((l) => l.includes('+ Rezerva')));
  });

  it('creates accounts, categories, budget and schedules', async () => {
    const plan = await loadExample();
    const res = await applyPlan(api, plan, { dry: false, log: quiet, today: TODAY });

    const accounts = await api.getAccounts();
    const by = Object.fromEntries(accounts.map((a) => [a.name, a]));
    assert.equal(accounts.length, 4);
    assert.equal(by['Kreditna kartica'].offbudget, true);
    assert.equal(by['Rezerva'].offbudget, false);
    assert.equal(await api.getAccountBalance(by['Tekoči račun'].id), 150000, 'reconciled up from 1.000 to 1.500');
    assert.equal(await api.getAccountBalance(by['Kreditna kartica'].id), -80000);
    assert.equal(await api.getAccountBalance(by['ETF'].id), 100000);
    assert.deepEqual(Object.keys(res.accountIds).sort(), accounts.map((a) => a.name).sort());

    const cats = await catNames();
    assert.ok(!('Usual Expenses' in cats) && !('Investments and Savings' in cats), 'default groups were renamed');
    assert.deepEqual(cats['Potrebe'].sort(), ['Hrana', 'Kredit', 'Položnice', 'Prevoz/gorivo', 'Zavarovanja', 'Zdravje'].sort());
    assert.ok(cats['Želje'].includes('Nakupi'), 'General moved to Želje and renamed');
    assert.ok(cats['Prihodnost'].includes('Rezerva'), 'Savings renamed');
    assert.ok(cats['Income'].includes('Inštrukcije'));
    assert.equal((await api.getCategories()).find((c) => c.name === 'Bills (Flexible)')?.hidden, true, 'leftover category is hidden');

    const month = await api.getBudgetMonth('2026-12');
    const budgeted = new Map(month.categoryGroups.flatMap((g) => (g.categories ?? []).map((c) => [c.name as string, c.budgeted as number])));
    assert.equal(budgeted.get('Rezerva'), 300000);
    assert.equal(budgeted.get('Kredit'), 20000);
    // on-budget cash 1.500 + 3.000, minus 3.280 budgeted
    assert.equal(res.toBudget, 150000 + 300000 - 328000);

    const schedules = await api.getSchedules();
    assert.deepEqual(schedules.map((s) => s.name).sort(), ['Kredit', 'Plačilo kartice']);
  });

  it('is idempotent: a second run changes nothing', async () => {
    const plan = await loadExample();
    const lines: string[] = [];
    const before = await api.getAccountBalance((await api.getAccounts()).find((a) => a.name === 'Tekoči račun')!.id);
    const res = await applyPlan(api, plan, { dry: false, log: (l) => lines.push(l), today: TODAY });
    assert.ok(!lines.some((l) => /^\s+[+~-] /.test(l)), `unexpected changes:\n${lines.join('\n')}`);
    assert.equal(await api.getAccountBalance(res.accountIds['Tekoči račun']), before);
    assert.equal((await api.getSchedules()).length, 2);
    const txs = await api.getTransactions(res.accountIds['Tekoči račun'], '2000-01-01', '2100-01-01');
    assert.equal(txs.filter((t) => t.notes === RECONCILE_NOTE).length, 1, 'only one reconcile adjustment');
  });
});
