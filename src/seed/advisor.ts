// Pushes the advisor part of a seed plan (debts, account kinds, settings) to a
// running advisor over its own HTTP API, so the advisor's store is never written
// from two processes.
import type { Plan } from './plan.ts';
import { eur } from './apply.ts';

export interface AdvisorOptions {
  baseUrl: string;
  user?: string;
  password?: string;
  dry: boolean;
  /** Replace debts even if the advisor already has some. */
  force: boolean;
  log: (line: string) => void;
}

const slug = (s: string): string =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'dolg';

export async function pushToAdvisor(plan: Plan, accountIds: Record<string, string>, o: AdvisorOptions): Promise<void> {
  const adv = plan.advisor;
  if (!adv) return;
  o.log('\nSVETOVALEC');

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (o.user && o.password) headers.Authorization = `Basic ${Buffer.from(`${o.user}:${o.password}`).toString('base64')}`;
  const call = async (method: string, path: string, body?: unknown): Promise<unknown> => {
    const res = await fetch(new URL(path, o.baseUrl), { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${(await res.text()).slice(0, 200)}`);
    return res.json();
  };

  const debts = (adv.debts ?? []).map((d) => ({
    id: d.account ? accountIds[d.account] ?? slug(d.name) : (d.id ?? slug(d.name)),
    name: d.name,
    balance: d.balance,
    apr: d.apr,
    minPayment: d.minPayment,
  }));
  const kinds: Record<string, string> = {};
  for (const [name, kind] of Object.entries(adv.accountKinds ?? {})) {
    const id = accountIds[name];
    if (id) kinds[id] = kind;
  }

  for (const d of debts) o.log(`  dolg: ${d.name}, ${eur(d.balance)}, ${d.apr} %, obrok ${eur(d.minPayment)}`);
  for (const [name, kind] of Object.entries(adv.accountKinds ?? {})) o.log(`  vrsta računa: ${name} = ${kind}`);
  if (adv.settings) o.log(`  nastavitve: ${Object.keys(adv.settings).join(', ')}`);
  if (o.dry) return;

  try {
    const current = (await call('GET', '/api/config')) as { debts?: unknown[] };
    if (debts.length) {
      if ((current.debts?.length ?? 0) > 0 && !o.force) {
        o.log('  ! svetovalec že ima vnesene dolgove, preskočeno (dodaj --force-advisor za zamenjavo)');
      } else {
        await call('PUT', '/api/debts', debts);
        o.log('  dolgovi vneseni');
      }
    }
    if (Object.keys(kinds).length) {
      await call('PUT', '/api/account-kinds', kinds);
      o.log('  vrste računov vnesene');
    }
    if (adv.settings) {
      await call('PUT', '/api/settings', adv.settings);
      o.log('  nastavitve vnesene');
    }
  } catch (e) {
    o.log(`  ! svetovalec ni dosegljiv ali je zavrnil zahtevo (${(e as Error).message}). Del za svetovalca preskočen.`);
  }
}
