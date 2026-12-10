import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { timingSafeEqual } from 'node:crypto';
import { loadConfig } from './config.ts';
import { currentMonth, Engine } from './engine.ts';
import { ActualSource } from './sources/actual.ts';
import { DemoSource } from './sources/demo.ts';
import type { DataSource } from './sources/source.ts';
import { Store } from './store.ts';
import { BadRequest, parseAccountKinds, parseAssets, parseBucketMap, parseDebts, parseSettings } from './validate.ts';

const PUBLIC_DIR = resolve(import.meta.dirname, '..', 'public');
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'",
};

const cfg = loadConfig();
const store = new Store(cfg.dataDir);
await store.load();
const source: DataSource = cfg.actual
  ? new ActualSource({ ...cfg.actual, cacheDir: join(cfg.dataDir, 'actual-cache') })
  : new DemoSource();
const engine = new Engine(source, store);

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SECURITY_HEADERS });
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > 256 * 1024) throw new BadRequest('Zahteva je prevelika');
    chunks.push(c as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch {
    throw new BadRequest('Neveljaven JSON');
  }
}

function authorized(req: IncomingMessage): boolean {
  if (!cfg.basicAuth) return true;
  const h = req.headers.authorization ?? '';
  if (!h.startsWith('Basic ')) return false;
  const given = Buffer.from(h.slice(6), 'base64');
  const expected = Buffer.from(`${cfg.basicAuth.user}:${cfg.basicAuth.password}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

async function serveStatic(path: string, res: ServerResponse) {
  const rel = normalize(path === '/' ? '/index.html' : path).replace(/^(\.\.[/\\])+/, '');
  const file = join(PUBLIC_DIR, rel);
  if (!file.startsWith(PUBLIC_DIR)) return send(res, 404, { error: 'Not found' });
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache', ...SECURITY_HEADERS });
    res.end(body);
  } catch {
    send(res, 404, { error: 'Not found' });
  }
}

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const { pathname } = url;
  const method = req.method ?? 'GET';

  if (pathname === '/healthz') return send(res, 200, { ok: true, source: source.kind });
  if (!authorized(req)) {
    res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="actual-advisor"', ...SECURITY_HEADERS });
    return res.end();
  }
  if (!pathname.startsWith('/api/')) {
    if (method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
    return serveStatic(pathname, res);
  }
  // Basic CSRF guard for writes: same-origin JSON only.
  if (method !== 'GET' && !(req.headers['content-type'] ?? '').startsWith('application/json')) {
    return send(res, 415, { error: 'Pričakujem application/json' });
  }

  const route = `${method} ${pathname}`;
  switch (route) {
    case 'GET /api/overview': {
      const month = url.searchParams.get('month') ?? currentMonth();
      if (!MONTH_RE.test(month)) throw new BadRequest('month: YYYY-MM');
      return send(res, 200, { ...(await engine.overview(month)), actualUrl: cfg.actualPublicUrl });
    }
    case 'GET /api/config': {
      const [categories, accounts] = await Promise.all([engine.categories(), engine.accounts()]);
      const d = store.get();
      return send(res, 200, { source: source.kind, settings: d.settings, debts: await engine.debts(accounts), manualAssets: d.manualAssets, categories, accounts });
    }
    case 'POST /api/debts/simulate': {
      const body = (await readJson(req)) as { extra?: unknown };
      const extra = typeof body.extra === 'number' && body.extra >= 0 && body.extra < 1e9 ? Math.round(body.extra) : 0;
      return send(res, 200, await engine.simulateDebts(extra));
    }
    case 'PUT /api/debts': {
      const debts = parseDebts(await readJson(req));
      return send(res, 200, (await store.update((d) => void (d.debts = debts))).debts);
    }
    case 'PUT /api/assets': {
      const assets = parseAssets(await readJson(req));
      return send(res, 200, (await store.update((d) => void (d.manualAssets = assets))).manualAssets);
    }
    case 'PUT /api/buckets': {
      const map = parseBucketMap(await readJson(req));
      return send(res, 200, (await store.update((d) => void Object.assign(d.bucketMap, map))).bucketMap);
    }
    case 'PUT /api/account-kinds': {
      const map = parseAccountKinds(await readJson(req));
      return send(res, 200, (await store.update((d) => void Object.assign(d.accountKinds, map))).accountKinds);
    }
    case 'PUT /api/settings': {
      const s = parseSettings(await readJson(req), store.get().settings);
      return send(res, 200, (await store.update((d) => void (d.settings = s))).settings);
    }
    case 'POST /api/refresh': {
      await source.refresh();
      return send(res, 200, { ok: true });
    }
    default:
      return send(res, 404, { error: 'Not found' });
  }
}

const server = createServer((req, res) => {
  handle(req, res).catch((e: unknown) => {
    if (e instanceof BadRequest) return send(res, 400, { error: e.message });
    console.error(e);
    send(res, 500, { error: 'Napaka na strežniku (podrobnosti v logu)' });
  });
});

server.listen(cfg.port, cfg.host, () => {
  console.log(`actual-advisor posluša na http://${cfg.host}:${cfg.port} (vir: ${source.kind})`);
});

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    server.close();
    source.close().finally(() => process.exit(0));
  });
}
