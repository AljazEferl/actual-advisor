import type { DataSource, RawAccount, RawCategory, RawMonth } from './source.ts';

// Sample data so the app can be tried without an Actual server (DEMO=1).
const CATS: Array<RawCategory & { base: number }> = [
  { id: 'c-income', name: 'Plača', group: 'Prihodki', isIncome: true, base: 0 },
  { id: 'c-rent', name: 'Najemnina', group: 'Stanovanje', isIncome: false, base: 55_000 },
  { id: 'c-utils', name: 'Elektrika in ogrevanje', group: 'Stanovanje', isIncome: false, base: 9_000 },
  { id: 'c-food', name: 'Hrana in trgovina', group: 'Vsakdan', isIncome: false, base: 32_000 },
  { id: 'c-fuel', name: 'Gorivo', group: 'Prevoz', isIncome: false, base: 12_000 },
  { id: 'c-ins', name: 'Zavarovanja', group: 'Stanovanje', isIncome: false, base: 6_000 },
  { id: 'c-phone', name: 'Telefon in internet', group: 'Vsakdan', isIncome: false, base: 4_500 },
  { id: 'c-rest', name: 'Restavracije in dostava', group: 'Prosti čas', isIncome: false, base: 21_000 },
  { id: 'c-subs', name: 'Naročnine', group: 'Prosti čas', isIncome: false, base: 3_500 },
  { id: 'c-hobby', name: 'Hobiji', group: 'Prosti čas', isIncome: false, base: 15_000 },
  { id: 'c-clothes', name: 'Oblačila', group: 'Prosti čas', isIncome: false, base: 8_000 },
  { id: 'c-save', name: 'Varčevanje', group: 'Prihodnost', isIncome: false, base: 20_000 },
  { id: 'c-debt', name: 'Dodatno odplačilo dolga', group: 'Prihodnost', isIncome: false, base: 15_000 },
];

const ACCOUNTS: RawAccount[] = [
  { id: 'a-trr', name: 'TRR', balance: 125_000, offBudget: false },
  { id: 'a-sav', name: 'Varčevalni račun', balance: 380_000, offBudget: false },
  { id: 'a-modra', name: 'Modra zavarovalnica (DPZ)', balance: 642_000, offBudget: true },
  { id: 'a-inr', name: 'INR', balance: 490_000, offBudget: true },
  { id: 'a-etf', name: 'Broker ETF', balance: 730_000, offBudget: true },
  { id: 'a-cc', name: 'Kreditna kartica', balance: -120_000, offBudget: false },
  { id: 'a-limit', name: 'Limit na TRR', balance: -80_000, offBudget: false },
  { id: 'a-car', name: 'Kredit za avto', balance: -640_000, offBudget: true },
];

// Deterministic pseudo-random wobble so months differ but tests are stable.
function wobble(seed: string): number {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return ((Math.abs(h) % 21) - 10) / 100; // -10 % .. +10 %
}

export class DemoSource implements DataSource {
  readonly kind = 'demo' as const;
  async accounts() {
    return structuredClone(ACCOUNTS);
  }
  async categories() {
    return CATS.map(({ base: _b, ...c }) => c);
  }
  async month(month: string): Promise<RawMonth> {
    const spentByCategory: Record<string, number> = {};
    for (const c of CATS) {
      if (c.isIncome) continue;
      const fixed = ['c-rent', 'c-ins', 'c-phone', 'c-save', 'c-debt'].includes(c.id);
      spentByCategory[c.id] = fixed ? c.base : Math.round(c.base * (1 + wobble(month + c.id)));
    }
    return { month, income: 240_000, spentByCategory };
  }
  async refresh() {}
  async close() {}
}
