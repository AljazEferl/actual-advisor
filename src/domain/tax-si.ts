// Slovenian rules relevant to personal finance. Amounts in cents.
// Verified December 2026 — update yearly (see docs/SETUP.sl.md, "Letna posodobitev").

export interface YearRules {
  /** Absolute cap of the tax relief for supplementary pension insurance (DPZ). */
  dpzReliefCap: number;
  /** DPZ relief is also capped at this percentage of gross salary. */
  dpzReliefPctOfGross: number;
  /** INR: max deposits in the first calendar year. */
  inrFirstYearCap: number;
  /** INR: max deposits each following year. */
  inrYearlyCap: number;
  /** INR: lifetime cap on deposits. */
  inrTotalCap: number;
  /** INR: tax on the positive return when money leaves the INR. */
  inrTaxRate: number;
}

export const RULES: Record<number, YearRules> = {
  2026: {
    dpzReliefCap: 322_418, // 3.224,18 €
    dpzReliefPctOfGross: 5.844,
    inrFirstYearCap: 2_000_000, // 20.000 €
    inrYearlyCap: 500_000, // 5.000 €
    inrTotalCap: 15_000_000, // 150.000 €
    inrTaxRate: 15,
  },
};

export function rulesFor(year: number): YearRules {
  if (RULES[year]) return RULES[year];
  // Fall back to the latest known year.
  const latest = Math.max(...Object.keys(RULES).map(Number));
  return RULES[latest];
}

export interface DpzStatus {
  limit: number; // max that still lowers income tax this year
  paid: number;
  remaining: number;
  basedOnGross: boolean;
}

export function dpzStatus(year: number, grossAnnualSalary: number | null, paidThisYear: number): DpzStatus {
  const r = rulesFor(year);
  let limit = r.dpzReliefCap;
  let basedOnGross = false;
  if (grossAnnualSalary && grossAnnualSalary > 0) {
    const pctLimit = Math.round((grossAnnualSalary * r.dpzReliefPctOfGross) / 100);
    if (pctLimit < limit) {
      limit = pctLimit;
      basedOnGross = true;
    }
  }
  return { limit, paid: paidThisYear, remaining: Math.max(0, limit - paidThisYear), basedOnGross };
}

export interface InrStatus {
  yearCap: number;
  paidThisYear: number;
  remainingThisYear: number;
  totalCap: number;
  paidTotal: number;
  remainingTotal: number;
  opened: boolean;
}

export function inrStatus(year: number, openedYear: number | null, paidThisYear: number, paidTotal: number): InrStatus {
  const r = rulesFor(year);
  const firstYear = openedYear === null || openedYear === year;
  const yearCap = firstYear ? r.inrFirstYearCap : r.inrYearlyCap;
  const remainingTotal = Math.max(0, r.inrTotalCap - paidTotal);
  return {
    yearCap,
    paidThisYear,
    remainingThisYear: Math.min(Math.max(0, yearCap - paidThisYear), remainingTotal),
    totalCap: r.inrTotalCap,
    paidTotal,
    remainingTotal,
    opened: openedYear !== null,
  };
}

/** 4 % rule (Bengen 1994, Trinity study 1998): portfolio needed for a yearly spend. */
export function fiNumber(yearlySpend: number): number {
  return yearlySpend * 25;
}
