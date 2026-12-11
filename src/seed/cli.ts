// One-time setup of an Actual budget from a JSON plan.
//
//   node --env-file-if-exists=.env src/seed/cli.ts seed/example.json --dry-run
//   node --env-file-if-exists=.env src/seed/cli.ts seed/example.json
//   cat moj-nacrt.json | node src/seed/cli.ts -        (plan from stdin)
//
// Uses the same ACTUAL_* variables as the advisor. Nothing is deleted; existing
// accounts and categories are matched by name and left alone.
import { mkdir, readFile } from 'node:fs/promises';
import { text } from 'node:stream/consumers';
import { join, resolve } from 'node:path';
import * as api from '@actual-app/api';
import { pushToAdvisor } from './advisor.ts';
import { applyPlan } from './apply.ts';
import { parsePlan, PlanError } from './plan.ts';

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith('--')));
const file = args.find((a) => !a.startsWith('--'));
const dry = flags.has('--dry-run');
const log = (line: string) => console.log(line);

if (!file || flags.has('--help')) {
  console.log('Uporaba: node src/seed/cli.ts <načrt.json | -> [--dry-run] [--no-advisor] [--force-advisor]');
  process.exit(file ? 0 : 1);
}

const { ACTUAL_SERVER_URL, ACTUAL_PASSWORD, ACTUAL_SYNC_ID, ACTUAL_E2E_PASSWORD } = process.env;
if (!ACTUAL_SERVER_URL || !ACTUAL_PASSWORD || !ACTUAL_SYNC_ID) {
  console.error('Manjka ACTUAL_SERVER_URL, ACTUAL_PASSWORD ali ACTUAL_SYNC_ID (glej .env.example).');
  process.exit(1);
}

let plan;
try {
  plan = parsePlan(JSON.parse(file === '-' ? await text(process.stdin) : await readFile(resolve(file), 'utf8')));
} catch (e) {
  console.error(e instanceof PlanError ? `Napaka v načrtu: ${e.message}` : `Načrta ni mogoče prebrati: ${(e as Error).message}`);
  process.exit(1);
}

// Separate cache dir: the running advisor keeps its own copy of the budget.
const dataDir = join(resolve(process.env.DATA_DIR ?? './data'), 'actual-seed-cache');
await mkdir(dataDir, { recursive: true });

log(dry ? 'SUHI ZAGON: nič se ne zapiše.' : 'Vnašam v Actual.');
try {
  await api.init({ dataDir, serverURL: ACTUAL_SERVER_URL, password: ACTUAL_PASSWORD });
  await api.downloadBudget(ACTUAL_SYNC_ID, ACTUAL_E2E_PASSWORD ? { password: ACTUAL_E2E_PASSWORD } : undefined);
  const { accountIds } = await applyPlan(api, plan, { dry, log });
  if (!dry) await api.sync();
  if (!flags.has('--no-advisor')) {
    await pushToAdvisor(plan, accountIds, {
      baseUrl: process.env.ADVISOR_URL ?? `http://127.0.0.1:${process.env.PORT ?? 5007}`,
      user: process.env.ADVISOR_USER,
      password: process.env.ADVISOR_PASSWORD,
      dry,
      force: flags.has('--force-advisor'),
      log,
    });
  }
  log(dry ? '\nKonec suhega zagona. Če je vse prav, ponovi brez --dry-run.' : '\nKončano. Odpri Actual in preveri.');
} catch (e) {
  console.error(`\nNapaka: ${(e as Error).message}`);
  process.exitCode = 1;
} finally {
  await api.shutdown();
}
