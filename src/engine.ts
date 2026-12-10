// Glue: combines raw source data + local store into everything the UI needs.
import { personalAdvice, TIPS } from './domain/advice.ts';
import { guessBucket, summarizeBuckets } from './domain/buckets.ts';
import { compareStrategies } from './domain/debt.ts';
import { ladder } from './domain/ladder.ts';
import { guessKind, netWorth } from './domain/networth.ts';
import { dpzStatus, fiNumber, inrStatus } from './domain/tax-si.ts';
import type { Account, Debt, MonthSnapshot } from './domain/types.ts';
import type { DataSource } from './sources/source.ts';
import { shiftMonth } from './sources/source.ts';
import type { Store } from './store.ts';

export function currentMonth(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export class Engine {
  private source: DataSource;
  private store: Store;
  constructor(source: DataSource, store: Store) {
    this.source = source;
    this.store = store;
  }

  async accounts(): Promise<Account[]> {
    const { accountKinds, manualAssets } = this.store.get();
    const raw = await this.source.accounts();
    const fromSource: Account[] = raw.map((a) => ({
      id: a.id,
      name: a.name,
      balance: a.balance,
      offBudget: a.offBudget,
      kind: accountKinds[a.id] ?? guessKind(a.name, a.balance),
      source: this.source.kind,
    }));
    const manual: Account[] = manualAssets.map((m) => ({ ...m, offBudget: true, source: 'manual' as const }));
    return [...fromSource, ...manual];
  }

  async categories() {
    const { bucketMap } = this.store.get();
    const cats = await this.source.categories();
    return cats.map((c) => ({
      ...c,
      bucket: c.isIncome ? ('ignore' as const) : (bucketMap[c.id] ?? guessBucket(c.name, c.group)),
      guessed: !c.isIncome && !(c.id in bucketMap),
    }));
  }

  async snapshot(month: string): Promise<MonthSnapshot> {
    const [raw, cats] = await Promise.all([this.source.month(month), this.categories()]);
    const byId = new Map(cats.map((c) => [c.id, c]));
    return {
      month,
      income: raw.income,
      categories: Object.entries(raw.spentByCategory).map(([id, spent]) => {
        const c = byId.get(id);
        return { categoryId: id, name: c?.name ?? id, group: c?.group ?? '', spent, bucket: c?.bucket ?? 'ignore' };
      }),
    };
  }

  /** Average monthly needs / total spend over the last 3 full months (or current if no history). */
  async averages(month: string) {
    const months = [1, 2, 3].map((d) => shiftMonth(month, -d));
    const snaps = await Promise.all(months.map((m) => this.snapshot(m)));
    const withData = snaps.filter((s) => s.income > 0 || s.categories.some((c) => c.spent !== 0));
    const use = withData.length ? withData : [await this.snapshot(month)];
    const sum = (f: (s: MonthSnapshot) => number) => Math.round(use.reduce((a, s) => a + f(s), 0) / use.length);
    const total = (s: MonthSnapshot, b?: string) =>
      s.categories.filter((c) => (b ? c.bucket === b : c.bucket === 'needs' || c.bucket === 'wants')).reduce((a, c) => a + c.spent, 0);
    return {
      months: use.length,
      income: sum((s) => s.income),
      needs: sum((s) => total(s, 'needs')),
      spend: sum((s) => total(s)),
      savings: sum((s) => total(s, 'savings')),
    };
  }

  /** Debts from the store; balances of linked Actual accounts are taken live. */
  async debts(accounts?: Account[]): Promise<Debt[]> {
    const { debts } = this.store.get();
    const accs = accounts ?? (await this.accounts());
    const byId = new Map(accs.map((a) => [a.id, a]));
    return debts.map((d) => {
      const linked = byId.get(d.id);
      return linked ? { ...d, name: d.name || linked.name, balance: Math.abs(linked.balance) } : d;
    });
  }

  async overview(month = currentMonth()) {
    const { settings } = this.store.get();
    const year = Number(month.slice(0, 4));
    const [snap, accounts, avg] = await Promise.all([this.snapshot(month), this.accounts(), this.averages(month)]);
    const debts = await this.debts(accounts);
    const buckets = summarizeBuckets(snap);
    // Debts entered only in the advisor (not tracked as an Actual account) still count against net worth.
    const ids = new Set(accounts.map((a) => a.id));
    const unlinked: Account[] = debts
      .filter((d) => !ids.has(d.id))
      .map((d) => ({ id: d.id, name: d.name, balance: -d.balance, kind: 'debt', offBudget: true, source: 'manual' }));
    const nw = netWorth([...accounts, ...unlinked]);
    const lad = ladder({
      settings,
      netWorth: nw,
      debts,
      monthlyNeeds: avg.needs,
      monthlyIncome: avg.income || snap.income,
      monthlyInvested: avg.savings,
    });
    const dpz = dpzStatus(year, settings.grossAnnualSalary, settings.pensionPaidThisYear);
    const inr = inrStatus(year, settings.inrOpenedYear, settings.inrPaidThisYear, settings.inrPaidTotal);
    const comparison = debts.length ? compareStrategies(debts, 0) : null;
    const advice = personalAdvice({
      settings,
      buckets,
      ladderCurrent: lad.current,
      debts,
      debtComparison: comparison,
      netWorth: nw,
      dpz,
      inr,
      monthlySpend: avg.spend,
      month: Number(month.slice(5, 7)),
    });
    const fi = fiNumber(avg.spend * 12);
    return {
      source: this.source.kind,
      month,
      buckets,
      ladder: lad,
      netWorth: nw,
      accounts,
      debts,
      averages: avg,
      reserve: { target: avg.needs * settings.emergencyMonths, have: Math.max(0, nw.liquid) },
      tax: { dpz, inr },
      fi: { target: fi, have: nw.invested + nw.retirement },
      advice,
      tips: TIPS,
    };
  }

  async simulateDebts(extraPerMonth: number) {
    return compareStrategies(await this.debts(), extraPerMonth);
  }
}
