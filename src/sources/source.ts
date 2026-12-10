// A data source delivers raw accounts, categories and per-month totals.
// Two implementations: Actual Budget (real) and Demo (sample data).

export interface RawAccount {
  id: string;
  name: string;
  balance: number; // cents
  offBudget: boolean;
}

export interface RawCategory {
  id: string;
  name: string;
  group: string;
  isIncome: boolean;
}

export interface RawMonth {
  month: string; // YYYY-MM
  income: number; // cents
  spentByCategory: Record<string, number>; // category id -> cents (positive = out)
}

export interface DataSource {
  readonly kind: 'actual' | 'demo';
  accounts(): Promise<RawAccount[]>;
  categories(): Promise<RawCategory[]>;
  month(month: string): Promise<RawMonth>;
  refresh(): Promise<void>;
  close(): Promise<void>;
}

export function monthRange(month: string): { start: string; end: string } {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { start: `${month}-01`, end: `${month}-${String(last).padStart(2, '0')}` };
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}
