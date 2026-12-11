# actual-advisor

A self-hosted **personal finance advisor on top of [Actual Budget](https://actualbudget.org)**.
Actual does the bookkeeping (accounts, bank sync, rules, envelope budgeting);
actual-advisor reads your budget and tells you **what to do next** to become debt free and build wealth.

UI is in Slovenian and includes Slovenia-specific rules (supplementary pension tax relief, INR),
but the core logic is country-agnostic.

## Features

- **50/30/20 check** — every Actual category is mapped to *needs / wants / savings*; see actual vs. plan each month.
- **Priority ladder** — starter reserve → expensive debt → 3–6 month reserve → invest 15 %+. The app detects which step you are on.
- **Debt planner** — month-by-month avalanche vs. snowball simulation, payoff dates, total interest, effect of extra payments.
- **Net worth** — checking, savings, supplementary pension (e.g. Modra), INR, investments, debts; Actual accounts plus manual assets.
- **Tax opportunities (SI)** — remaining supplementary pension relief (min(5,844 % gross, 3.224,18 € in 2026)) and INR yearly/total caps.
- **FI number** — yearly spend × 25 (4 % rule) and progress.
- **Advisor** — principles from Clason, Ramsey, Warren/Tyagi, Sethi, Bogle/Collins, Housel, Trinity study; each with *what / why / how*, plus personalised "do this now" messages.
- **Read-only** towards Actual: the advisor never writes to your budget.

## Architecture

```
 phone / laptop ──Tailscale (HTTPS, tailnet only)──┐
                                                    ▼
 Hetzner VPS   ┌── actual-server :5006 (127.0.0.1) ◄── bank sync (Enable Banking)
 (Podman)      │          ▲ @actual-app/api (read-only)
               └── advisor :5007 (127.0.0.1) ── data/advisor.json (debt rates, mapping, manual assets)
                         nightly restic backup ──► Cloudflare R2 (encrypted)
```

- Node 22+, TypeScript run directly via Node's type stripping (no build step), zero runtime dependencies besides `@actual-app/api`.
- Vanilla JS PWA frontend, strict CSP, no external requests.

## Quick start (demo data)

```bash
npm install
npm run demo            # http://127.0.0.1:5007 (works on Windows, macOS, Linux)
npm test                # unit + integration tests
npm run typecheck
```

## Run Actual + advisor together

```bash
cp .env.example .env
docker compose up -d --build   # Actual :5006, advisor :5007
```

Set up Actual at http://127.0.0.1:5006, copy its Sync ID into `.env` (with `ACTUAL_PASSWORD`), run `docker compose up -d` again.

Without Docker: point `ACTUAL_SERVER_URL` in `.env` to your Actual server and run `npm start` (`.env` is loaded automatically).

Keep the `@actual-app/api` version equal to your Actual server version.

## Deploy

Full guide (Slovenian): [docs/SETUP.sl.md](docs/SETUP.sl.md) — Hetzner + Podman quadlets + Tailscale + restic backup to R2.

## API

| Method | Path | |
|---|---|---|
| GET | `/api/overview?month=YYYY-MM` | everything the UI needs |
| GET | `/api/config` | settings, debts, categories, accounts |
| POST | `/api/debts/simulate` | `{ "extra": cents }` → avalanche vs. snowball |
| PUT | `/api/debts`, `/api/assets`, `/api/buckets`, `/api/account-kinds`, `/api/settings` | save advisor data |
| POST | `/api/refresh` | sync with Actual now |

All amounts are integer cents.

## One-time setup from a plan

`npm run seed -- seed/example.json --dry-run` creates accounts, categories, this month's budget, recurring items and advisor debts from a JSON plan (see `seed/example.json`; amounts in cents). It only adds and matches by name, so re-running is safe. Personal plans named `seed/*.local.json` are git-ignored. Details: `docs/SETUP.sl.md`.

## Privacy

Your data never leaves your server. The repository contains only code; `data/`, `.env`, backups and `seed/*.local.json` are git-ignored.

## Disclaimer

Educational tool, not financial advice. Tax limits are verified for 2026 and must be updated yearly in `src/domain/tax-si.ts`.

## License

MIT © Aljaž Eferl
