import type { Debt } from './types.ts';

export type Strategy = 'avalanche' | 'snowball';

export interface PayoffEvent {
  id: string;
  name: string;
  month: number; // 1-based month in which the debt reaches 0
}

export interface SimulationResult {
  strategy: Strategy;
  months: number;
  totalInterest: number; // cents
  totalPaid: number; // cents
  payoffOrder: PayoffEvent[];
  /** true if the payments never cover the interest (debt grows forever). */
  never: boolean;
}

const MAX_MONTHS = 600;

/** Order in which extra money is thrown at debts. */
export function orderDebts(debts: Debt[], strategy: Strategy): Debt[] {
  const copy = [...debts];
  if (strategy === 'avalanche') {
    // Highest interest first (mathematically cheapest).
    copy.sort((a, b) => b.apr - a.apr || a.balance - b.balance);
  } else {
    // Smallest balance first (quick wins, Gal & McShane 2012).
    copy.sort((a, b) => a.balance - b.balance || b.apr - a.apr);
  }
  return copy;
}

/**
 * Month-by-month simulation. Every month: interest accrues, every debt gets
 * its minimum payment, and all remaining money (extra + freed-up minimums,
 * "rolling snowball") goes to the first unpaid debt in strategy order.
 */
export function simulate(debts: Debt[], extraPerMonth: number, strategy: Strategy): SimulationResult {
  const ordered = orderDebts(debts.filter((d) => d.balance > 0), strategy);
  const balances = new Map(ordered.map((d) => [d.id, d.balance]));
  const budget = ordered.reduce((s, d) => s + d.minPayment, 0) + Math.max(0, extraPerMonth);
  const payoffOrder: PayoffEvent[] = [];
  let totalInterest = 0;
  let totalPaid = 0;
  let month = 0;

  while ([...balances.values()].some((b) => b > 0)) {
    month++;
    if (month > MAX_MONTHS) {
      return { strategy, months: Infinity, totalInterest, totalPaid, payoffOrder, never: true };
    }
    // 1) interest
    for (const d of ordered) {
      const b = balances.get(d.id)!;
      if (b <= 0) continue;
      const interest = Math.round((b * d.apr) / 100 / 12);
      balances.set(d.id, b + interest);
      totalInterest += interest;
    }
    // 2) minimum payments
    let available = budget;
    for (const d of ordered) {
      const b = balances.get(d.id)!;
      if (b <= 0) continue;
      const pay = Math.min(d.minPayment, b, available);
      balances.set(d.id, b - pay);
      available -= pay;
      totalPaid += pay;
    }
    // 3) everything left goes to the target debt(s) in order
    for (const d of ordered) {
      if (available <= 0) break;
      const b = balances.get(d.id)!;
      if (b <= 0) continue;
      const pay = Math.min(b, available);
      balances.set(d.id, b - pay);
      available -= pay;
      totalPaid += pay;
    }
    for (const d of ordered) {
      if (balances.get(d.id)! <= 0 && !payoffOrder.some((p) => p.id === d.id)) {
        payoffOrder.push({ id: d.id, name: d.name, month });
      }
    }
    // Guard: if nothing was paid off and balances grow, bail out early.
    if (month === 24) {
      const now = [...balances.values()].reduce((s, b) => s + Math.max(0, b), 0);
      const start = ordered.reduce((s, d) => s + d.balance, 0);
      if (now >= start) {
        return { strategy, months: Infinity, totalInterest, totalPaid, payoffOrder, never: true };
      }
    }
  }
  return { strategy, months: month, totalInterest, totalPaid, payoffOrder, never: false };
}

export interface Comparison {
  avalanche: SimulationResult;
  snowball: SimulationResult;
  /** How much interest avalanche saves vs. snowball (cents, >= 0 normally). */
  interestSaved: number;
  recommended: Strategy;
}

export function compareStrategies(debts: Debt[], extraPerMonth: number): Comparison {
  const avalanche = simulate(debts, extraPerMonth, 'avalanche');
  const snowball = simulate(debts, extraPerMonth, 'snowball');
  const interestSaved = snowball.totalInterest - avalanche.totalInterest;
  // If the difference is tiny (< 50 €), quick wins of snowball are worth more for motivation.
  const recommended: Strategy = interestSaved < 5_000 ? 'snowball' : 'avalanche';
  return { avalanche, snowball, interestSaved, recommended };
}
