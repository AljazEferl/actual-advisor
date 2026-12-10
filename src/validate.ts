// Minimal input validation for the JSON API (no dependencies).
import type { AccountKind, Bucket, Debt, Settings } from './domain/types.ts';
import { defaultSettings } from './domain/types.ts';
import type { ManualAsset } from './store.ts';

export class BadRequest extends Error {}

const BUCKETS: Bucket[] = ['needs', 'wants', 'savings', 'ignore'];
const KINDS: AccountKind[] = ['checking', 'savings', 'pension', 'inr', 'investment', 'debt', 'other'];

function cents(v: unknown, field: string, { min = 0 } = {}): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || !Number.isInteger(v) || v < min || v > 1e13) {
    throw new BadRequest(`${field}: pričakujem celo število centov`);
  }
  return v;
}
function str(v: unknown, field: string, max = 120): string {
  if (typeof v !== 'string' || v.trim() === '' || v.length > max) throw new BadRequest(`${field}: neveljaven niz`);
  return v.trim();
}
function num(v: unknown, field: string, min: number, max: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw new BadRequest(`${field}: izven meja`);
  return v;
}
function arr(v: unknown, field: string): unknown[] {
  if (!Array.isArray(v) || v.length > 500) throw new BadRequest(`${field}: pričakujem seznam`);
  return v;
}
function obj(v: unknown, field: string): Record<string, unknown> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new BadRequest(`${field}: pričakujem objekt`);
  return v as Record<string, unknown>;
}

export function parseDebts(v: unknown): Debt[] {
  return arr(v, 'debts').map((d, i) => {
    const o = obj(d, `debts[${i}]`);
    return {
      id: str(o.id, 'id', 80),
      name: str(o.name, 'name'),
      balance: cents(o.balance, 'balance'),
      apr: num(o.apr, 'apr', 0, 100),
      minPayment: cents(o.minPayment, 'minPayment'),
    };
  });
}

export function parseAssets(v: unknown): ManualAsset[] {
  return arr(v, 'manualAssets').map((a, i) => {
    const o = obj(a, `manualAssets[${i}]`);
    if (!KINDS.includes(o.kind as AccountKind)) throw new BadRequest('kind: neveljavna vrsta');
    return { id: str(o.id, 'id', 80), name: str(o.name, 'name'), kind: o.kind as AccountKind, balance: cents(o.balance, 'balance', { min: -1e13 }) };
  });
}

export function parseMap<T extends string>(v: unknown, allowed: T[], field: string): Record<string, T> {
  const o = obj(v, field);
  const out: Record<string, T> = {};
  for (const [k, val] of Object.entries(o)) {
    if (k.length > 80 || !allowed.includes(val as T)) throw new BadRequest(`${field}.${k}: neveljavna vrednost`);
    out[k] = val as T;
  }
  return out;
}
export const parseBucketMap = (v: unknown) => parseMap(v, BUCKETS, 'bucketMap');
export const parseAccountKinds = (v: unknown) => parseMap(v, KINDS, 'accountKinds');

export function parseSettings(v: unknown, current: Settings): Settings {
  const o = obj(v, 'settings');
  const s: Settings = { ...defaultSettings, ...current };
  if ('grossAnnualSalary' in o) s.grossAnnualSalary = o.grossAnnualSalary === null ? null : cents(o.grossAnnualSalary, 'grossAnnualSalary');
  if ('starterReserve' in o) s.starterReserve = cents(o.starterReserve, 'starterReserve');
  if ('emergencyMonths' in o) s.emergencyMonths = num(o.emergencyMonths, 'emergencyMonths', 1, 24);
  if ('expensiveDebtApr' in o) s.expensiveDebtApr = num(o.expensiveDebtApr, 'expensiveDebtApr', 0, 100);
  if ('investTargetPct' in o) s.investTargetPct = num(o.investTargetPct, 'investTargetPct', 0, 100);
  if ('pensionPaidThisYear' in o) s.pensionPaidThisYear = cents(o.pensionPaidThisYear, 'pensionPaidThisYear');
  if ('inrPaidTotal' in o) s.inrPaidTotal = cents(o.inrPaidTotal, 'inrPaidTotal');
  if ('inrPaidThisYear' in o) s.inrPaidThisYear = cents(o.inrPaidThisYear, 'inrPaidThisYear');
  if ('inrOpenedYear' in o) s.inrOpenedYear = o.inrOpenedYear === null ? null : num(o.inrOpenedYear, 'inrOpenedYear', 2026, 2100);
  return s;
}
