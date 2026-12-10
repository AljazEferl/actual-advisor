import { mkdir } from 'node:fs/promises';
import * as api from '@actual-app/api';
import type { DataSource, RawAccount, RawCategory, RawMonth } from './source.ts';
import { monthRange } from './source.ts';

export interface ActualConfig {
  serverURL: string;
  password: string;
  syncId: string;
  /** Only if the budget file uses end-to-end encryption. */
  e2ePassword?: string;
  cacheDir: string;
  /** Minimum seconds between syncs with the server. */
  syncIntervalSec: number;
}

type Tx = {
  id: string;
  account: string;
  category?: string | null;
  amount: number;
  transfer_id?: string | null;
  starting_balance_flag?: boolean;
  is_parent?: boolean;
  subtransactions?: Tx[];
};

/**
 * Read-only bridge to Actual Budget via the official @actual-app/api.
 * The advisor never writes to the budget.
 */
export class ActualSource implements DataSource {
  readonly kind = 'actual' as const;
  private lastSync = 0;
  private ready: Promise<void> | null = null;
  // The API is a singleton with global state, so serialise all calls.
  private queue: Promise<unknown> = Promise.resolve();

  private cfg: ActualConfig;
  constructor(cfg: ActualConfig) {
    this.cfg = cfg;
  }

  private run<T>(fn: () => Promise<T>): Promise<T> {
    const p = this.queue.then(async () => {
      await this.init();
      return fn();
    });
    this.queue = p.catch(() => undefined);
    return p;
  }

  private init(): Promise<void> {
    if (!this.ready) {
      this.ready = (async () => {
        await mkdir(this.cfg.cacheDir, { recursive: true });
        await api.init({ dataDir: this.cfg.cacheDir, serverURL: this.cfg.serverURL, password: this.cfg.password });
        await api.downloadBudget(this.cfg.syncId, this.cfg.e2ePassword ? { password: this.cfg.e2ePassword } : undefined);
        this.lastSync = Date.now();
      })().catch((e) => {
        this.ready = null; // allow retry on next request
        throw e;
      });
    }
    return this.ready;
  }

  private async maybeSync() {
    if (Date.now() - this.lastSync > this.cfg.syncIntervalSec * 1000) {
      await api.sync();
      this.lastSync = Date.now();
    }
  }

  refresh(): Promise<void> {
    return this.run(async () => {
      await api.sync();
      this.lastSync = Date.now();
    });
  }

  accounts(): Promise<RawAccount[]> {
    return this.run(async () => {
      await this.maybeSync();
      const accounts = (await api.getAccounts()).filter((a) => !a.closed);
      return Promise.all(
        accounts.map(async (a) => ({
          id: a.id,
          name: a.name,
          balance: await api.getAccountBalance(a.id),
          offBudget: Boolean(a.offbudget),
        })),
      );
    });
  }

  categories(): Promise<RawCategory[]> {
    return this.run(async () => {
      await this.maybeSync();
      const groups = await api.getCategoryGroups();
      const out: RawCategory[] = [];
      for (const g of groups) {
        for (const c of g.categories ?? []) {
          out.push({ id: c.id, name: c.name, group: g.name, isIncome: Boolean(c.is_income || g.is_income) });
        }
      }
      return out;
    });
  }

  month(month: string): Promise<RawMonth> {
    return this.run(async () => {
      await this.maybeSync();
      const { start, end } = monthRange(month);
      const [accounts, groups] = await Promise.all([api.getAccounts(), api.getCategoryGroups()]);
      const incomeCats = new Set<string>();
      for (const g of groups) for (const c of g.categories ?? []) if (c.is_income || g.is_income) incomeCats.add(c.id);

      let income = 0;
      const spentByCategory: Record<string, number> = {};
      for (const a of accounts) {
        if (a.closed) continue;
        const txs = (await api.getTransactions(a.id, start, end)) as Tx[];
        for (const t of txs.flatMap((t) => (t.subtransactions?.length ? t.subtransactions : [t]))) {
          // Opening balances are not spending. Transfers between on-budget accounts
          // have no category and are skipped; a transfer to an off-budget account
          // (e.g. ETF, Modra) does carry a category and counts — usually as savings.
          if (t.starting_balance_flag || !t.category) continue;
          if (incomeCats.has(t.category)) {
            income += t.amount;
          } else {
            spentByCategory[t.category] = (spentByCategory[t.category] ?? 0) - t.amount;
          }
        }
      }
      return { month, income, spentByCategory };
    });
  }

  async close(): Promise<void> {
    if (this.ready) await api.shutdown();
  }
}
