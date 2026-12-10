// All money values are integer cents (same convention as Actual Budget).

export type Bucket = 'needs' | 'wants' | 'savings' | 'ignore';

export type AccountKind =
  | 'checking' // TRR
  | 'savings' // varčevalni račun
  | 'pension' // dodatno pokojninsko zavarovanje (npr. Modra)
  | 'inr' // individualni naložbeni račun
  | 'investment' // ETF, delnice, skladi
  | 'debt' // kreditna kartica, limit, kredit
  | 'other';

export interface Debt {
  id: string;
  name: string;
  balance: number; // cents, positive
  apr: number; // annual rate in percent, e.g. 19.9
  minPayment: number; // cents per month
}

export interface Account {
  id: string;
  name: string;
  balance: number; // cents (negative for debts)
  kind: AccountKind;
  offBudget: boolean;
  source: 'actual' | 'manual' | 'demo';
}

export interface CategorySpend {
  categoryId: string;
  name: string;
  group: string;
  spent: number; // cents, positive = money out
  bucket: Bucket;
}

export interface MonthSnapshot {
  month: string; // YYYY-MM
  income: number; // cents
  categories: CategorySpend[];
}

export interface Settings {
  /** Bruto letna plača — za izračun meje olajšave za DPZ. */
  grossAnnualSalary: number | null;
  /** Mini rezerva (stopnica 1), privzeto 1.000 €. */
  starterReserve: number;
  /** Koliko mesecev stroškov naj pokrije polna rezerva. */
  emergencyMonths: number;
  /** Letna obrestna mera, nad katero dolg velja za "drag". */
  expensiveDebtApr: number;
  /** Ciljni delež prihodka za investiranje (stopnica 4). */
  investTargetPct: number;
  /** Lastne vplačila v DPZ letos (cents). */
  pensionPaidThisYear: number;
  /** Vplačila na INR (cents) skupaj in letos. */
  inrPaidTotal: number;
  inrPaidThisYear: number;
  /** Leto odprtja INR (prvo leto velja višja meja). */
  inrOpenedYear: number | null;
}

export const defaultSettings: Settings = {
  grossAnnualSalary: null,
  starterReserve: 100_000,
  emergencyMonths: 6,
  expensiveDebtApr: 7,
  investTargetPct: 15,
  pensionPaidThisYear: 0,
  inrPaidTotal: 0,
  inrPaidThisYear: 0,
  inrOpenedYear: null,
};
