import type { BucketSummary } from './buckets.ts';
import type { Comparison } from './debt.ts';
import type { LadderStep } from './ladder.ts';
import type { NetWorth } from './networth.ts';
import type { DpzStatus, InrStatus } from './tax-si.ts';
import { fiNumber } from './tax-si.ts';
import type { Debt, Settings } from './types.ts';

export type TipCategory = 'osnove' | 'dolgovi' | 'vlaganje';

export interface Tip {
  id: string;
  cat: TipCategory;
  title: string;
  source: string;
  what: string;
  why: string;
  how: string;
}

/** Library of principles from well-known personal finance authors, adapted for Slovenia. */
export const TIPS: Tip[] = [
  {
    id: 'pay-yourself-first', cat: 'osnove', title: 'Najprej plačaj sebi',
    source: 'George S. Clason, Najbogatejši mož v Babilonu',
    what: 'Del plače (vsaj 10 %) odložiš takoj, ko pride na račun, in ne šele tisto, kar ostane konec meseca.',
    why: 'Kar ostane na računu, se porabi. Če varčevanje pride prvo, se poraba prilagodi preostanku in ne obratno.',
    how: 'Nastavi trajni nalog na dan plače za 20 % v kupček Varčevanje (kategorija v Actual).',
  },
  {
    id: 'emergency-fund', cat: 'osnove', title: 'Rezerva za nujne primere',
    source: 'Standardno priporočilo finančnih planerjev',
    what: 'Najprej mini rezerva (~1.000 €), kasneje 3–6 mesečnih stroškov na ločenem varčevalnem računu.',
    why: 'Brez rezerve vsak pokvarjen avto ali zobozdravnik konča na kreditni kartici in dolg raste nazaj.',
    how: 'Premoženje kaže, koliko odstotkov cilja imaš. Cilj se izračuna iz tvojih povprečnih potreb.',
  },
  {
    id: 'avalanche', cat: 'dolgovi', title: 'Avalanche: najprej najdražji dolg',
    source: 'Matematično optimalna metoda',
    what: 'Vsem dolgovom plačuješ minimum, ves presežek gre na dolg z najvišjo obrestno mero.',
    why: 'Obresti so strošek brez protivrednosti. Dolg z 19,9 % te stane več kot katerikoli donos, ki ga varno dobiš drugje.',
    how: 'Zaslon Dolgovi izračuna vrstni red, datum konca in koliko obresti prihraniš z vsakim dodatnim evrom.',
  },
  {
    id: 'snowball', cat: 'dolgovi', title: 'Snowball: najprej najmanjši dolg',
    source: 'Dave Ramsey · raziskava Gal & McShane (2012)',
    what: 'Presežek gre na najmanjši dolg, ne glede na obrestno mero. Ko ga odplačaš, njegov obrok "skotališ" na naslednjega.',
    why: 'Raziskave kažejo, da hitre zmage povečajo verjetnost, da ljudje vztrajajo do konca. Stane malo več, vendar deluje psihološko.',
    how: 'Na zaslonu Dolgovi preklopi na Snowball in poglej razliko v obrestih. Če je majhna, izberi tisto, ki te motivira.',
  },
  {
    id: 'baby-steps', cat: 'osnove', title: 'Vrstni red korakov (Baby Steps)',
    source: 'Dave Ramsey',
    what: 'Mini rezerva → odplačilo dragih dolgov → rezerva 3–6 mesecev → vlaganje 15 % → ostali cilji.',
    why: 'En cilj naenkrat. Če hkrati varčuješ, vlagaš in odplačuješ, napreduješ povsod počasi in obupaš.',
    how: 'Lestvica na Pregledu sama ugotovi, na kateri stopnici si.',
  },
  {
    id: '50-30-20', cat: 'osnove', title: 'Pravilo 50/30/20',
    source: 'Elizabeth Warren in Amelia Warren Tyagi, All Your Worth',
    what: '50 % neto prihodka za potrebe, 30 % za želje, 20 % za varčevanje in odplačilo dolgov.',
    why: 'Preprosto razmerje, ki ga lahko preveriš v 10 sekundah. Če potrebe presegajo 50 %, je problem v fiksnih stroških in ne v kavi.',
    how: 'V Nastavitvah vsako kategorijo iz Actual dodeliš enemu kupčku, Pregled pa pokaže dejansko razmerje proti planu.',
  },
  {
    id: 'automate', cat: 'osnove', title: 'Avtomatiziraj in porabi brez slabe vesti',
    source: 'Ramit Sethi, I Will Teach You to Be Rich',
    what: 'Varčevanje in vlaganje nastavi kot trajne naloge. Kar ostane v kupčku Želje, porabi brez slabe vesti.',
    why: 'Sistem je zanesljivejši od volje. Odrekanje vsemu ne zdrži, zavestna poraba za stvari, ki ti res pomenijo, pa zdrži.',
    how: 'V Actual uporabi "schedules" za trajne naloge; svetovalec te opozori le, ko Želje presežejo plan.',
  },
  {
    id: 'index-funds', cat: 'vlaganje', title: 'Poceni razpršeni indeksni skladi',
    source: 'John Bogle · J. L. Collins, The Simple Path to Wealth',
    what: 'Dolgoročno vlagaj v širok indeksni ETF z nizkimi stroški, redno vsak mesec, ne glede na dogajanje na trgu.',
    why: 'Večina aktivnih upravljavcev dolgoročno ne premaga indeksa, stroški pa se obrestujejo proti tebi.',
    how: 'Premoženje loči INR od navadnega trgovalnega računa; označi račune v Nastavitvah.',
  },
  {
    id: 'tax-advantaged', cat: 'vlaganje', title: 'Najprej davčno ugodni računi',
    source: 'Prilagojeno za Slovenijo',
    what: 'Najprej izkoristi olajšavo za dodatno pokojninsko zavarovanje in limit INR, šele nato navaden trgovalni račun.',
    why: 'Olajšava zniža dohodnino že letos, na INR pa plačaš 15 % davka samo na donos in šele ob izplačilu.',
    how: 'Kartica Davčne priložnosti pokaže, koliko lahko še vplačaš do 31. 12.',
  },
  {
    id: 'lifestyle-creep', cat: 'vlaganje', title: 'Pazi na rast življenjskega sloga',
    source: 'Morgan Housel, The Psychology of Money',
    what: 'Ko dobiš povišico ali odplačaš dolg, vsaj polovico razlike preusmeri v varčevanje.',
    why: 'Bogastvo je denar, ki ga ne porabiš in ga zato ne vidiš. Večji prihodek brez večjega varčevanja ne pomeni večjega premoženja.',
    how: 'Ko odplačaš dolg, njegov obrok v Actual preusmeri v kategorijo varčevanja.',
  },
  {
    id: 'fi-number', cat: 'vlaganje', title: 'Številka finančne neodvisnosti',
    source: 'Študija Trinity · William Bengen (pravilo 4 %)',
    what: 'Letni stroški × 25 je okviren znesek naložb, pri katerem lahko živiš od donosa.',
    why: 'Konkreten cilj spremeni "biti wealthy" v številko, ki jo lahko meriš vsak mesec.',
    how: 'Premoženje iz tvojih povprečnih stroškov izračuna to številko in pokaže, koliko poti si že prehodil.',
  },
];

export interface AdviceContext {
  settings: Settings;
  buckets: BucketSummary;
  ladderCurrent: LadderStep;
  debts: Debt[];
  debtComparison: Comparison | null;
  netWorth: NetWorth;
  dpz: DpzStatus;
  inr: InrStatus;
  monthlySpend: number;
  month: number; // 1..12
}

export interface Advice {
  tipId: string;
  priority: number; // lower = more important
  message: string; // personalised, concrete "do this now"
}

const eur = (c: number) =>
  (c / 100).toLocaleString('sl-SI', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });

/** Rules engine: which tips apply to *you* right now, with a concrete action. */
export function personalAdvice(ctx: AdviceContext): Advice[] {
  const out: Advice[] = [];
  const { settings, buckets, ladderCurrent, debts, debtComparison, netWorth, dpz, inr } = ctx;
  const b = Object.fromEntries(buckets.buckets.map((x) => [x.bucket, x]));

  out.push({ tipId: 'baby-steps', priority: 0, message: `Si na stopnici ${ladderCurrent.n} od 4: ${ladderCurrent.title}. ${ladderCurrent.detail}` });

  if (ladderCurrent.n === 1) {
    out.push({ tipId: 'emergency-fund', priority: 1, message: `Do mini rezerve ti manjka ${eur(Math.max(0, settings.starterReserve - netWorth.liquid))}. Vse dodatne evre ta mesec daj tja.` });
  }
  if (ladderCurrent.n === 2 && debtComparison) {
    const rec = debtComparison.recommended;
    const r = debtComparison[rec];
    const first = r.payoffOrder[0];
    out.push({
      tipId: rec === 'avalanche' ? 'avalanche' : 'snowball',
      priority: 1,
      message: r.never
        ? 'S trenutnimi obroki se dolgovi ne zmanjšujejo. Povečaj obrok ali se pogovori z banko o reprogramu.'
        : `Samo z minimalnimi obroki boš brez vseh dolgov v ${r.months} mesecih (${rec === 'avalanche' ? 'avalanche' : 'snowball'}${first ? `, prvi pade "${first.name}"` : ''}). Vsak dodaten evro na zaslonu Dolgovi to skrajša.`,
    });
  }
  if (ladderCurrent.n === 3) {
    out.push({ tipId: 'emergency-fund', priority: 1, message: ladderCurrent.detail });
  }
  if (b.needs && b.needs.over > 0) {
    out.push({ tipId: '50-30-20', priority: 2, message: `Potrebe so ${b.needs.pctOfIncome.toFixed(0)} % prihodka (plan 50 %). Preveri fiksne stroške: najemnino, zavarovanja, naročnine, kredit.` });
  }
  if (b.wants && b.wants.over > 0) {
    out.push({ tipId: 'automate', priority: 2, message: `Želje so ${eur(b.wants.over)} nad planom. Ostanek meseca: samo nujno.` });
  }
  if (b.savings && buckets.income > 0 && b.savings.spent < b.savings.plan) {
    out.push({ tipId: 'pay-yourself-first', priority: 3, message: `Ta mesec si za prihodnost odložil ${eur(b.savings.spent)} od ${eur(b.savings.plan)}. Nastavi trajni nalog na dan plače.` });
  }
  if (buckets.unmappedCategories.length > 0) {
    out.push({ tipId: '50-30-20', priority: 4, message: `Kategorije brez kupčka: ${buckets.unmappedCategories.slice(0, 5).join(', ')}. Dodeli jih v Nastavitvah.` });
  }
  if (ladderCurrent.n >= 3 && dpz.remaining > 0) {
    const urgent = ctx.month >= 10;
    out.push({ tipId: 'tax-advantaged', priority: urgent ? 1 : 3, message: `Do olajšave za dodatno pokojninsko lahko letos vplačaš še ${eur(dpz.remaining)}${urgent ? ' (rok: 31. december).' : '.'}` });
  }
  if (ladderCurrent.n >= 4 && inr.remainingThisYear > 0) {
    out.push({ tipId: 'tax-advantaged', priority: 3, message: `Na INR lahko letos vplačaš še ${eur(inr.remainingThisYear)}.` });
  }
  if (ladderCurrent.n >= 3) {
    const fi = fiNumber(ctx.monthlySpend * 12);
    if (fi > 0) {
      const have = netWorth.invested + netWorth.retirement;
      out.push({ tipId: 'fi-number', priority: 5, message: `Tvoja številka FI: ${eur(fi)}. Prehodil si ${((have / fi) * 100).toFixed(1)} % poti.` });
    }
  }
  if (debts.length === 0 && ladderCurrent.n >= 4) {
    out.push({ tipId: 'lifestyle-creep', priority: 5, message: 'Ko se ti prihodek poveča, vsaj polovico povišice preusmeri v vlaganje.' });
  }
  return out.sort((a, z) => a.priority - z.priority);
}
