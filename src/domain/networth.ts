import type { Account, AccountKind } from './types.ts';

export const KIND_LABELS: Record<AccountKind, string> = {
  checking: 'Transakcijski račun',
  savings: 'Varčevalni račun',
  pension: 'Dodatno pokojninsko',
  inr: 'INR',
  investment: 'Naložbe',
  debt: 'Dolgovi',
  other: 'Drugo',
};

export interface NetWorth {
  total: number;
  liquid: number; // checking + savings: available immediately
  retirement: number; // pension
  invested: number; // inr + investment
  debts: number; // negative or 0
  byKind: Record<AccountKind, number>;
}

export function netWorth(accounts: Account[]): NetWorth {
  const byKind = Object.fromEntries(Object.keys(KIND_LABELS).map((k) => [k, 0])) as Record<AccountKind, number>;
  for (const a of accounts) {
    // Debts are stored as negative balances; accept positive input for manual debts too.
    byKind[a.kind] += a.kind === 'debt' ? -Math.abs(a.balance) : a.balance;
  }
  const liquid = byKind.checking + byKind.savings;
  const retirement = byKind.pension;
  const invested = byKind.inr + byKind.investment;
  const debts = byKind.debt;
  return { total: liquid + retirement + invested + debts + byKind.other, liquid, retirement, invested, debts, byKind };
}

/** First guess of account kind from its name (user can override in settings). */
export function guessKind(name: string, balance: number): AccountKind {
  const s = name.toLowerCase();
  if (/modra|pokojnin|pension|kapitalska|dpz/.test(s)) return 'pension';
  if (/\binr\b|naložben/.test(s)) return 'inr';
  if (/etf|broker|ibkr|interactive|trading|delnic|sklad|invest|revolut invest/.test(s)) return 'investment';
  if (/varč|saving|depozit|rezerv/.test(s)) return 'savings';
  if (/kartic|credit|limit|kredit|loan|posojil/.test(s) || balance < 0) return 'debt';
  if (/trr|tekoč|checking|račun|nlb|nkbm|ok banka|sparkasse|addiko|unicredit|intesa|delavska|dh/.test(s)) return 'checking';
  return 'other';
}
