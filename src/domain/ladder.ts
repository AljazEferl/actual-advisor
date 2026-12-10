import type { Debt, Settings } from './types.ts';
import type { NetWorth } from './networth.ts';

export interface LadderStep {
  n: 1 | 2 | 3 | 4;
  title: string;
  done: boolean;
  progress: number; // 0..1
  detail: string;
}

export interface LadderInput {
  settings: Settings;
  netWorth: NetWorth;
  debts: Debt[];
  monthlyNeeds: number; // average monthly spend on needs (cents)
  monthlyIncome: number;
  monthlyInvested: number; // savings bucket going to long-term investments
}

const eur = (c: number) =>
  (c / 100).toLocaleString('sl-SI', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });

/**
 * Priority ladder, a blend of Ramsey's Baby Steps and the r/personalfinance
 * "prime directive": starter reserve → expensive debt → full reserve → invest.
 */
export function ladder(input: LadderInput): { steps: LadderStep[]; current: LadderStep } {
  const { settings, netWorth, debts, monthlyNeeds, monthlyIncome, monthlyInvested } = input;
  const liquid = Math.max(0, netWorth.liquid);
  const expensive = debts.filter((d) => d.balance > 0 && d.apr >= settings.expensiveDebtApr);
  const expensiveTotal = expensive.reduce((s, d) => s + d.balance, 0);
  const fullReserve = monthlyNeeds * settings.emergencyMonths;
  const investTarget = Math.round((monthlyIncome * settings.investTargetPct) / 100);

  const s1: LadderStep = {
    n: 1,
    title: 'Mini rezerva',
    done: liquid >= settings.starterReserve,
    progress: Math.min(1, liquid / settings.starterReserve),
    detail: `Imej ${eur(settings.starterReserve)} na računu, da te nepričakovan strošek ne požene nazaj v limit.`,
  };
  const s2: LadderStep = {
    n: 2,
    title: 'Poplačaj drage dolgove',
    done: expensiveTotal === 0,
    progress: expensiveTotal === 0 ? 1 : 0,
    detail:
      expensiveTotal === 0
        ? 'Nimaš dolgov z obrestmi nad mejo. Odlično.'
        : `${expensive.length} ${expensive.length === 1 ? 'dolg' : 'dolgovi'} nad ${settings.expensiveDebtApr} %: skupaj ${eur(expensiveTotal)}.`,
  };
  const s3: LadderStep = {
    n: 3,
    title: `Rezerva za ${settings.emergencyMonths} mesecev`,
    done: fullReserve > 0 && liquid >= fullReserve,
    progress: fullReserve > 0 ? Math.min(1, liquid / fullReserve) : 0,
    detail:
      fullReserve > 0
        ? `Cilj ${eur(fullReserve)} (${settings.emergencyMonths} × nujni stroški). Imaš ${eur(liquid)}.`
        : 'Razporedi kategorije v "potrebe", da izračunam cilj rezerve.',
  };
  const s4: LadderStep = {
    n: 4,
    title: `Investiraj ${settings.investTargetPct} %+`,
    done: investTarget > 0 && monthlyInvested >= investTarget,
    progress: investTarget > 0 ? Math.min(1, monthlyInvested / investTarget) : 0,
    detail: `Cilj ${eur(investTarget)} na mesec v indeksne sklade, INR ali DPZ.`,
  };
  const steps = [s1, s2, s3, s4];
  const current = steps.find((s) => !s.done) ?? s4;
  return { steps, current };
}
