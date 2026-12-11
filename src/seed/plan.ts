// Seed plan: a JSON file that describes the starting setup of the budget
// (accounts, categories, this month's amounts, recurring items, advisor debts).
// All money values are integer cents, like everywhere else in this project.
import type { AccountKind, Settings } from '../domain/types.ts';

export interface AccountSpec {
  name: string;
  offbudget?: boolean;
  /** Opening balance for a new account; for an existing one the target balance if `reconcile` is true. */
  balance: number;
  /** Existing account only: add ONE adjustment transaction so the balance matches `balance`. */
  reconcile?: boolean;
}
export interface CategorySpec {
  name: string;
  /** Existing (e.g. default English) category to rename and move into this group. */
  renameFrom?: string;
}
export interface GroupSpec {
  name: string;
  renameFrom?: string;
  categories: CategorySpec[];
}
export interface ScheduleSpec {
  name: string;
  /** Account the money leaves / arrives on. */
  account: string;
  payee: string;
  /** Name of another account: the schedule becomes a transfer to it (payee is ignored). */
  transferTo?: string;
  /** Cents; negative = money out. */
  amount: number;
  /** Day of month (1-31). */
  day: number;
  /** First date, YYYY-MM-DD. */
  start: string;
  endAfter?: number;
  /** Category suggested for this payee (creates a payee rule). */
  category?: string;
  /** Post automatically (default: no — Actual only shows it as upcoming). */
  auto?: boolean;
}
export interface DebtSpec {
  id?: string;
  name: string;
  /** Name of an Actual account that holds this debt; its balance is then read live. */
  account?: string;
  balance: number;
  apr: number;
  minPayment: number;
}
export interface Plan {
  /** Month for the budgeted amounts, YYYY-MM. */
  month: string;
  accounts: AccountSpec[];
  incomeCategories?: string[];
  groups: GroupSpec[];
  /** Category names to hide (leftovers of the default budget). */
  hide?: string[];
  /** Category name -> cents. */
  budget?: Record<string, number>;
  schedules?: ScheduleSpec[];
  advisor?: {
    debts?: DebtSpec[];
    /** Account name -> kind. */
    accountKinds?: Record<string, AccountKind>;
    settings?: Partial<Settings>;
  };
}

export class PlanError extends Error {}

const KINDS: AccountKind[] = ['checking', 'savings', 'pension', 'inr', 'investment', 'debt', 'other'];

function obj(v: unknown, at: string): Record<string, unknown> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new PlanError(`${at}: pričakujem objekt`);
  return v as Record<string, unknown>;
}
function list(v: unknown, at: string): unknown[] {
  if (!Array.isArray(v)) throw new PlanError(`${at}: pričakujem seznam`);
  return v;
}
function text(v: unknown, at: string): string {
  if (typeof v !== 'string' || v.trim() === '' || v.length > 120) throw new PlanError(`${at}: pričakujem besedilo`);
  return v.trim();
}
function optText(v: unknown, at: string): string | undefined {
  return v === undefined ? undefined : text(v, at);
}
function cents(v: unknown, at: string): number {
  if (typeof v !== 'number' || !Number.isInteger(v) || Math.abs(v) > 1e11) throw new PlanError(`${at}: pričakujem celo število centov`);
  return v;
}
function int(v: unknown, at: string, min: number, max: number): number {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) throw new PlanError(`${at}: pričakujem celo število ${min}–${max}`);
  return v;
}
function date(v: unknown, at: string): string {
  const s = text(v, at);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new PlanError(`${at}: pričakujem YYYY-MM-DD`);
  return s;
}

export function parsePlan(raw: unknown): Plan {
  const o = obj(raw, 'plan');
  const month = text(o.month, 'month');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new PlanError('month: pričakujem YYYY-MM');

  const accounts = list(o.accounts, 'accounts').map((a, i) => {
    const x = obj(a, `accounts[${i}]`);
    return {
      name: text(x.name, `accounts[${i}].name`),
      offbudget: Boolean(x.offbudget),
      balance: cents(x.balance, `accounts[${i}].balance`),
      reconcile: Boolean(x.reconcile),
    } satisfies AccountSpec;
  });

  const groups = list(o.groups, 'groups').map((g, i) => {
    const x = obj(g, `groups[${i}]`);
    return {
      name: text(x.name, `groups[${i}].name`),
      renameFrom: optText(x.renameFrom, `groups[${i}].renameFrom`),
      categories: list(x.categories, `groups[${i}].categories`).map((c, j) => {
        if (typeof c === 'string') return { name: text(c, `groups[${i}].categories[${j}]`) };
        const y = obj(c, `groups[${i}].categories[${j}]`);
        return { name: text(y.name, `groups[${i}].categories[${j}].name`), renameFrom: optText(y.renameFrom, `groups[${i}].categories[${j}].renameFrom`) };
      }),
    } satisfies GroupSpec;
  });

  const plan: Plan = { month, accounts, groups };
  if (o.incomeCategories !== undefined) plan.incomeCategories = list(o.incomeCategories, 'incomeCategories').map((c, i) => text(c, `incomeCategories[${i}]`));
  if (o.hide !== undefined) plan.hide = list(o.hide, 'hide').map((c, i) => text(c, `hide[${i}]`));
  if (o.budget !== undefined) {
    plan.budget = {};
    for (const [k, v] of Object.entries(obj(o.budget, 'budget'))) plan.budget[text(k, 'budget key')] = cents(v, `budget.${k}`);
  }
  if (o.schedules !== undefined) {
    plan.schedules = list(o.schedules, 'schedules').map((s, i) => {
      const x = obj(s, `schedules[${i}]`);
      const at = `schedules[${i}]`;
      const spec: ScheduleSpec = {
        name: text(x.name, `${at}.name`),
        account: text(x.account, `${at}.account`),
        payee: text(x.payee, `${at}.payee`),
        amount: cents(x.amount, `${at}.amount`),
        day: int(x.day, `${at}.day`, 1, 31),
        start: date(x.start, `${at}.start`),
      };
      if (x.transferTo !== undefined) spec.transferTo = text(x.transferTo, `${at}.transferTo`);
      if (x.endAfter !== undefined) spec.endAfter = int(x.endAfter, `${at}.endAfter`, 1, 1000);
      if (x.category !== undefined) spec.category = text(x.category, `${at}.category`);
      if (x.auto !== undefined) spec.auto = Boolean(x.auto);
      return spec;
    });
  }
  if (o.advisor !== undefined) {
    const a = obj(o.advisor, 'advisor');
    plan.advisor = {};
    if (a.debts !== undefined) {
      plan.advisor.debts = list(a.debts, 'advisor.debts').map((d, i) => {
        const x = obj(d, `advisor.debts[${i}]`);
        const at = `advisor.debts[${i}]`;
        const apr = x.apr;
        if (typeof apr !== 'number' || apr < 0 || apr > 100) throw new PlanError(`${at}.apr: 0–100`);
        const spec: DebtSpec = {
          name: text(x.name, `${at}.name`),
          balance: int(x.balance, `${at}.balance`, 0, 1e11),
          apr,
          minPayment: int(x.minPayment, `${at}.minPayment`, 0, 1e11),
        };
        if (x.id !== undefined) spec.id = text(x.id, `${at}.id`);
        if (x.account !== undefined) spec.account = text(x.account, `${at}.account`);
        return spec;
      });
    }
    if (a.accountKinds !== undefined) {
      plan.advisor.accountKinds = {};
      for (const [k, v] of Object.entries(obj(a.accountKinds, 'advisor.accountKinds'))) {
        if (!KINDS.includes(v as AccountKind)) throw new PlanError(`advisor.accountKinds.${k}: neveljavna vrsta`);
        plan.advisor.accountKinds[k] = v as AccountKind;
      }
    }
    if (a.settings !== undefined) plan.advisor.settings = obj(a.settings, 'advisor.settings') as Partial<Settings>;
  }

  // Cross references, so a typo fails before anything is written.
  const accountNames = new Set(accounts.map((a) => a.name));
  const categoryNames = new Set([...groups.flatMap((g) => g.categories.map((c) => c.name)), ...(plan.incomeCategories ?? [])]);
  for (const name of Object.keys(plan.budget ?? {})) {
    if (!categoryNames.has(name)) throw new PlanError(`budget: kategorija "${name}" ni na seznamu kategorij`);
  }
  for (const s of plan.schedules ?? []) {
    if (s.category && !categoryNames.has(s.category)) throw new PlanError(`schedules: kategorija "${s.category}" ni na seznamu kategorij`);
  }
  return plan;
}
