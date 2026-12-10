import type { Bucket, MonthSnapshot } from './types.ts';

export const TARGETS: Record<Exclude<Bucket, 'ignore'>, number> = {
  needs: 50,
  wants: 30,
  savings: 20,
};

export interface BucketResult {
  bucket: Exclude<Bucket, 'ignore'>;
  spent: number; // cents
  plan: number; // cents
  pctOfIncome: number; // 0..100+
  over: number; // cents above plan (0 if within)
}

export interface BucketSummary {
  income: number;
  buckets: BucketResult[];
  unassigned: number; // income not spent/saved in any bucket
  unmappedCategories: string[]; // category names without a bucket
}

/**
 * 50/30/20 (Elizabeth Warren & Amelia Tyagi, "All Your Worth", 2005):
 * 50 % needs, 30 % wants, 20 % savings and extra debt payments, of net income.
 */
export function summarizeBuckets(snapshot: MonthSnapshot): BucketSummary {
  const income = snapshot.income;
  const spent = { needs: 0, wants: 0, savings: 0 };
  const unmapped: string[] = [];
  for (const c of snapshot.categories) {
    if (c.bucket === 'ignore') {
      if (c.spent !== 0) unmapped.push(c.name);
      continue;
    }
    spent[c.bucket] += c.spent;
  }
  const buckets: BucketResult[] = (Object.keys(TARGETS) as Array<keyof typeof TARGETS>).map((b) => {
    const plan = Math.round((income * TARGETS[b]) / 100);
    return {
      bucket: b,
      spent: spent[b],
      plan,
      pctOfIncome: income > 0 ? (spent[b] / income) * 100 : 0,
      // For savings "over" is good, so we only report over-spending for needs/wants.
      over: b === 'savings' ? 0 : Math.max(0, spent[b] - plan),
    };
  });
  const unassigned = income - spent.needs - spent.wants - spent.savings;
  return { income, buckets, unassigned, unmappedCategories: unmapped };
}

/** Heuristic first guess for a category's bucket, by Slovene/English name. */
export function guessBucket(name: string, group = ''): Bucket {
  // Group name wins: groups named after the buckets map directly.
  const g = group.toLowerCase();
  if (/potreb|needs/.test(g)) return 'needs';
  if (/želj|zelj|wants/.test(g)) return 'wants';
  if (/prihodnost|future|savings|varč/.test(g)) return 'savings';
  const s = `${group} ${name}`.toLowerCase();
  const has = (...words: string[]) => words.some((w) => s.includes(w));
  if (has('varč', 'savings', 'invest', 'etf', 'pokojnin', 'inr', 'rezerv', 'dolg', 'debt', 'odplač')) return 'savings';
  if (
    has('najem', 'rent', 'stanovanj', 'kredit', 'hrana', 'groceries', 'trgovin', 'elektri', 'ogrevan', 'voda',
      'komunal', 'zavarovan', 'insurance', 'gorivo', 'prevoz', 'transport', 'zdravj', 'lekarn', 'internet',
      'telefon', 'vrtec', 'šola', 'utilities', 'bills', 'položnic')
  )
    return 'needs';
  if (
    has('restavr', 'dostava', 'restaurant', 'zabav', 'hobi', 'potovan', 'travel', 'oblačil', 'clothing',
      'naročnin', 'subscription', 'netflix', 'spotify', 'darila', 'gifts', 'shopping', 'kava', 'izlet')
  )
    return 'wants';
  return 'ignore';
}
