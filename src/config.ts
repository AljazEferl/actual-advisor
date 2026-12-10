import { resolve } from 'node:path';

export interface Config {
  host: string;
  port: number;
  dataDir: string;
  demo: boolean;
  actual: {
    serverURL: string;
    password: string;
    syncId: string;
    e2ePassword?: string;
    syncIntervalSec: number;
  } | null;
  basicAuth: { user: string; password: string } | null;
  /** Link to the Actual UI shown in the advisor header (optional). */
  actualPublicUrl: string | null;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env, argv: string[] = process.argv): Config {
  const dataDir = resolve(env.DATA_DIR ?? './data');
  const demo = env.DEMO === '1' || env.DEMO === 'true' || argv.includes('--demo');
  const hasActual = Boolean(env.ACTUAL_SERVER_URL && env.ACTUAL_PASSWORD && env.ACTUAL_SYNC_ID);
  if (!demo && !hasActual) {
    throw new Error(
      'Manjka konfiguracija: nastavi ACTUAL_SERVER_URL, ACTUAL_PASSWORD in ACTUAL_SYNC_ID ali DEMO=1 (glej .env.example).',
    );
  }
  return {
    host: env.HOST ?? '127.0.0.1',
    port: Number(env.PORT ?? 5007),
    dataDir,
    demo,
    actual:
      !demo && hasActual
        ? {
            serverURL: env.ACTUAL_SERVER_URL!,
            password: env.ACTUAL_PASSWORD!,
            syncId: env.ACTUAL_SYNC_ID!,
            e2ePassword: env.ACTUAL_E2E_PASSWORD || undefined,
            syncIntervalSec: Number(env.SYNC_INTERVAL_SEC ?? 120),
          }
        : null,
    actualPublicUrl: /^https?:\/\//.test(env.ACTUAL_PUBLIC_URL ?? '') ? env.ACTUAL_PUBLIC_URL! : null,
    basicAuth:
      env.ADVISOR_USER && env.ADVISOR_PASSWORD ? { user: env.ADVISOR_USER, password: env.ADVISOR_PASSWORD } : null,
  };
}
