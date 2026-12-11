// Applies a seed plan to an open Actual budget through the official API.
// Safe to re-run: everything is matched by name and skipped when it already exists.
import type * as ActualApi from '@actual-app/api';
import type { Plan } from './plan.ts';

export type Api = typeof ActualApi;

export interface ApplyOptions {
  dry: boolean;
  log: (line: string) => void;
  /** YYYY-MM-DD, injectable for tests. */
  today?: string;
}
export interface ApplyResult {
  /** Account name -> Actual id (only accounts that exist after the run). */
  accountIds: Record<string, string>;
  /** "To Budget" for the plan's month after the run (cents), null in dry-run. */
  toBudget: number | null;
}

export const RECONCILE_NOTE = 'seed: uskladitev z bančnim stanjem';

export const eur = (cents: number): string =>
  `${(cents / 100).toLocaleString('sl-SI', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;

function localToday(): string {
  return new Date().toLocaleDateString('sv-SE');
}

interface Ctx extends ApplyOptions {
  api: Api;
}

export async function applyPlan(api: Api, plan: Plan, opts: ApplyOptions): Promise<ApplyResult> {
  const ctx: Ctx = { api, ...opts, today: opts.today ?? localToday() };
  const accountIds = await ensureAccounts(ctx, plan);
  const categoryIds = await ensureCategories(ctx, plan);
  await setBudget(ctx, plan, categoryIds);
  await ensureSchedules(ctx, plan, accountIds, categoryIds);
  let toBudget: number | null = null;
  if (!ctx.dry) {
    toBudget = (await api.getBudgetMonth(plan.month)).toBudget;
    ctx.log(`\nTo Budget za ${plan.month} po vnosu: ${eur(toBudget)}`);
  }
  return { accountIds, toBudget };
}

// ---------------------------------------------------------------- accounts

async function ensureAccounts(ctx: Ctx, plan: Plan): Promise<Record<string, string>> {
  const { api, log, dry } = ctx;
  log('\nRAČUNI');
  const ids: Record<string, string> = {};
  const existing = (await api.getAccounts()).filter((a) => !a.closed);
  const startingCat = (await api.getCategories()).find((c) => c.name === 'Starting Balances');

  for (const spec of plan.accounts) {
    const found = existing.find((a) => a.name === spec.name);
    if (!found) {
      log(`  + ${spec.name} (${spec.offbudget ? 'off budget' : 'on budget'}), začetno stanje ${eur(spec.balance)}`);
      if (!dry) ids[spec.name] = await api.createAccount({ name: spec.name, offbudget: Boolean(spec.offbudget) }, spec.balance);
      continue;
    }
    ids[spec.name] = found.id;
    if (!spec.reconcile) {
      log(`  = ${spec.name} že obstaja, ne spreminjam`);
      continue;
    }
    // One-time adjustment: never repeat it, or real transactions would be "reconciled" away.
    const past = await api.getTransactions(found.id, '2000-01-01', '2100-01-01');
    if (past.some((t) => t.notes === RECONCILE_NOTE)) {
      log(`  = ${spec.name} je bil že usklajen, preskočeno`);
      continue;
    }
    const diff = spec.balance - (await api.getAccountBalance(found.id));
    if (diff === 0) {
      log(`  = ${spec.name} ima že stanje ${eur(spec.balance)}`);
      continue;
    }
    log(`  ~ ${spec.name}: uskladitev na ${eur(spec.balance)} (razlika ${eur(diff)})`);
    if (!dry) {
      await api.addTransactions(found.id, [
        { date: ctx.today!, amount: diff, notes: RECONCILE_NOTE, cleared: true, ...(spec.offbudget || !startingCat ? {} : { category: startingCat.id }) },
      ]);
    }
  }
  return ids;
}

// -------------------------------------------------------------- categories

async function ensureCategories(ctx: Ctx, plan: Plan): Promise<Map<string, string>> {
  const { api, log, dry } = ctx;
  log('\nKATEGORIJE');
  // No options: `{ hidden: true }` would return ONLY hidden groups.
  const fetchGroups = () => api.getCategoryGroups();
  let groups = await fetchGroups();
  const findCat = (name: string) => groups.flatMap((g) => g.categories ?? []).find((c) => c.name === name);

  for (const gs of plan.groups) {
    let group = groups.find((g) => g.name === gs.name && !g.is_income);
    if (!group && gs.renameFrom) {
      const old = groups.find((g) => g.name === gs.renameFrom && !g.is_income);
      if (old) {
        log(`  ~ skupina "${old.name}" -> "${gs.name}"`);
        if (!dry) await api.updateCategoryGroup(old.id, { name: gs.name });
        group = { ...old, name: gs.name };
      }
    }
    if (!group) {
      log(`  + skupina "${gs.name}"`);
      if (!dry) {
        await api.createCategoryGroup({ name: gs.name, is_income: false });
        groups = await fetchGroups();
        group = groups.find((g) => g.name === gs.name);
      }
    }
    if (!dry && !group) throw new Error(`Skupine "${gs.name}" ni bilo mogoče ustvariti`);
    const groupId = group?.id ?? `dry:${gs.name}`;

    for (const cs of gs.categories) {
      let cat = findCat(cs.name);
      if (!cat && cs.renameFrom) cat = findCat(cs.renameFrom);
      if (!cat) {
        log(`    + ${cs.name}`);
        if (!dry) await api.createCategory({ name: cs.name, group_id: groupId, is_income: false });
      } else if (cat.name !== cs.name || cat.group_id !== groupId) {
        log(`    ~ ${cat.name} -> ${cs.name}`);
        if (!dry) await api.updateCategory(cat.id, { name: cs.name, group_id: groupId });
      } else {
        log(`    = ${cs.name}`);
      }
      if (!dry) groups = await fetchGroups();
    }
  }

  const incomeGroup = groups.find((g) => g.is_income);
  for (const name of plan.incomeCategories ?? []) {
    if (findCat(name)) {
      log(`  = prihodek ${name}`);
      continue;
    }
    log(`  + prihodek ${name}`);
    if (!dry) {
      if (!incomeGroup) throw new Error('V proračunu ni skupine za prihodke');
      await api.createCategory({ name, group_id: incomeGroup.id, is_income: true });
      groups = await fetchGroups();
    }
  }

  for (const name of plan.hide ?? []) {
    const cat = findCat(name);
    if (!cat || cat.hidden) continue;
    log(`  - skrijem "${name}"`);
    if (!dry) await api.updateCategory(cat.id, { hidden: true });
  }

  const map = new Map<string, string>();
  for (const g of groups) for (const c of g.categories ?? []) if (!map.has(c.name)) map.set(c.name, c.id);
  return map;
}

// ------------------------------------------------------------------ budget

async function setBudget(ctx: Ctx, plan: Plan, categoryIds: Map<string, string>): Promise<void> {
  const { api, log, dry } = ctx;
  const entries = Object.entries(plan.budget ?? {});
  if (!entries.length) return;
  log(`\nPRORAČUN ${plan.month}`);
  let total = 0;
  for (const [name, amount] of entries) {
    log(`  ${name.padEnd(28)} ${eur(amount).padStart(14)}`);
    total += amount;
  }
  log(`  ${'Skupaj razporejeno'.padEnd(28)} ${eur(total).padStart(14)}`);
  if (dry) return;
  await api.batchBudgetUpdates(async () => {
    for (const [name, amount] of entries) {
      const id = categoryIds.get(name);
      if (!id) throw new Error(`Kategorija "${name}" ne obstaja`);
      await api.setBudgetAmount(plan.month, id, amount);
    }
  });
}

// --------------------------------------------------------------- schedules

async function ensureSchedules(ctx: Ctx, plan: Plan, accountIds: Record<string, string>, categoryIds: Map<string, string>): Promise<void> {
  const { api, log, dry } = ctx;
  const specs = plan.schedules ?? [];
  if (!specs.length) return;
  log('\nPONAVLJAJOČE TRANSAKCIJE');
  const have = new Set((await api.getSchedules()).map((s) => s.name));
  const allAccounts = new Map((await api.getAccounts()).map((a) => [a.name, a.id]));
  const idOf = (name: string): string => {
    const id = accountIds[name] ?? allAccounts.get(name);
    if (!id) throw new Error(`Račun "${name}" ne obstaja`);
    return id;
  };

  for (const s of specs) {
    if (have.has(s.name)) {
      log(`  = ${s.name} že obstaja`);
      continue;
    }
    log(`  + ${s.name}: ${eur(s.amount)}, vsakega ${s.day}.${s.endAfter ? `, še ${s.endAfter}x` : ''}`);
    if (dry) continue;

    const payees = await api.getPayees();
    let payeeId: string | undefined;
    if (s.transferTo) {
      payeeId = payees.find((p) => p.transfer_acct === idOf(s.transferTo!))?.id;
      if (!payeeId) throw new Error(`Za prenos na "${s.transferTo}" ni plačnika (transfer payee)`);
    } else {
      payeeId = payees.find((p) => p.name === s.payee)?.id ?? (await api.createPayee({ name: s.payee }));
    }
    await api.createSchedule({
      name: s.name,
      posts_transaction: Boolean(s.auto),
      payee: payeeId,
      account: idOf(s.account),
      amount: s.amount,
      amountOp: 'is',
      date: {
        frequency: 'monthly',
        start: s.start,
        patterns: [{ value: s.day, type: 'day' }],
        ...(s.endAfter ? { endMode: 'after_n_occurrences' as const, endOccurrences: s.endAfter } : { endMode: 'never' as const }),
      },
    });

    if (s.category) {
      const categoryId = categoryIds.get(s.category);
      if (!categoryId) throw new Error(`Kategorija "${s.category}" ne obstaja`);
      const rules = await api.getRules();
      const exists = rules.some(
        (r) =>
          r.conditions.some((c) => c.field === 'payee' && c.op === 'is' && c.value === payeeId) &&
          r.actions.some((a) => 'field' in a && a.field === 'category'),
      );
      if (!exists) {
        await api.createRule({
          stage: 'pre',
          conditionsOp: 'and',
          conditions: [{ field: 'payee', op: 'is', value: payeeId }],
          actions: [{ op: 'set', field: 'category', value: categoryId }],
        });
        log(`      pravilo: ${s.transferTo ?? s.payee} -> ${s.category}`);
      }
    }
  }
}
