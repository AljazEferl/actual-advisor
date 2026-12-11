<div align="center">

<img src="public/icon.svg" width="72" alt="">

# actual-advisor

**A self-hosted personal finance advisor on top of [Actual Budget](https://actualbudget.org).**
Actual keeps the books. The advisor reads them and tells you what to do next to get out of debt and build wealth.

**English** · [Slovenščina](README.sl.md)

![License: MIT](https://img.shields.io/badge/license-MIT-0F766E)
![Node 22.18+](https://img.shields.io/badge/node-22.18%2B-14181B)
![Actual Budget 26.12](https://img.shields.io/badge/Actual%20Budget-26.12-4338CA)
![Self-hosted](https://img.shields.io/badge/self--hosted-yes-C2410C)

</div>

> [!WARNING]
> **Not financial advice.** This is an educational tool. Its calculations and tips are general, are based only on the data you enter, and may be wrong or out of date (tax limits change every year). They do not take your full situation into account and do not replace a licensed financial, tax or legal professional. You alone are responsible for your decisions. The app asks every user to accept this before first use. See [Disclaimer](#disclaimer).

<p align="center"><img src="docs/screenshots/overview.png" alt="Overview, net worth, advice and the not-financial-advice prompt"></p>

## Why

Budgeting apps show where the money went. They rarely say what to do next. actual-advisor adds that layer to Actual Budget. You keep Actual for accounts, bank sync, rules and envelope budgeting, and the advisor turns your numbers into a plan.

## Features

| | |
|---|---|
| **50/30/20 check** | Each category maps to *needs / wants / future*. The advisor compares actual spending against plan every month, using group names such as Potrebe / Želje / Prihodnost. |
| **Priority ladder** | Starter reserve → expensive debt → 3–6 month reserve → invest 15 %+. The advisor detects which step you are on. |
| **Debt planner** | Month-by-month avalanche vs. snowball simulation, with payoff dates, total interest and the effect of extra payments. |
| **Net worth** | Checking, savings, supplementary pension, INR, investments and debts, from Actual accounts plus manual assets. |
| **Slovenian tax rules** | Remaining supplementary pension (DPZ) tax relief, and INR yearly and lifetime caps. |
| **FI number** | Yearly spending × 25 (4 % rule), with your progress toward it. |
| **Advice library** | Principles from Clason, Ramsey, Warren/Tyagi, Sethi, Bogle/Collins, Housel and the Trinity study. Each tip explains *what / why / how*, plus personal "do this now" messages. |
| **One-time seed** | Create accounts, categories, this month's budget, recurring payments and debts from one JSON plan. |
| **Private by design** | Runs on your own server. Read-only toward Actual, no external requests, strict CSP. |

## Quick start (demo data)

```bash
npm install
npm run demo      # http://127.0.0.1:5007 (Windows, macOS, Linux)
npm test
npm run typecheck
```

## Run with Actual

```bash
cp .env.example .env
docker compose up -d --build   # Actual :5006, advisor :5007
```

Set up Actual at http://127.0.0.1:5006, then copy its **Sync ID** and password into `.env` and run `docker compose up -d` again. Without Docker, point `ACTUAL_SERVER_URL` at your Actual server and run `npm start`.

Keep `@actual-app/api` on the same version as your Actual server.

## Production (Hetzner + Podman + Tailscale)

```
 phone / laptop ──Tailscale (HTTPS, tailnet only)──┐
                                                    ▼
 VPS (Podman)  ┌── actual-server :5006 (127.0.0.1)
               │          ▲ @actual-app/api (read-only)
               └── advisor :5007 (127.0.0.1) ── data/advisor.json
                         nightly restic backup ──► Cloudflare R2 (encrypted)
```

`sudo ./deploy/scripts/install.sh` sets up rootless Podman quadlets, Tailscale HTTPS and backups. The full step-by-step guide is in Slovenian: [docs/SETUP.sl.md](docs/SETUP.sl.md).

## One-time setup from a plan

```bash
npm run seed -- seed/example.json --dry-run   # shows what would change
npm run seed -- seed/example.json             # applies it
```

The seed only adds things and matches existing items by name, so running it again is safe. Amounts are in cents. Personal plans named `seed/*.local.json` are git-ignored.

## API

| Method | Path | |
|---|---|---|
| GET | `/api/overview?month=YYYY-MM` | everything the UI needs |
| GET | `/api/config` | settings, debts, categories, accounts |
| POST | `/api/debts/simulate` | `{ "extra": cents }` → avalanche vs. snowball |
| PUT | `/api/debts`, `/api/assets`, `/api/buckets`, `/api/account-kinds`, `/api/settings` | save advisor data |
| POST | `/api/refresh` | sync with Actual now |

All amounts are integer cents.

## Tech

Node 22+ runs TypeScript directly through type stripping, with no build step. The only runtime dependency is `@actual-app/api`. The frontend is a vanilla JS PWA with a strict Content Security Policy. Tests use `node:test`, including integration tests against a real local Actual budget.

## Privacy

Your financial data never leaves your server. The repository contains only code. `data/`, `.env`, backups and `seed/*.local.json` are git-ignored.

## Disclaimer

actual-advisor is provided for **educational and informational purposes only** and does **not** constitute financial, investment, tax or legal advice. Nothing in this software or its documentation is a recommendation to buy, sell or hold any financial product or to take any financial decision.

- Results depend entirely on the data you provide and on simplified models. They may be incomplete, inaccurate or out of date.
- Tax limits are verified for 2026 only and must be updated yearly in `src/domain/tax-si.ts`.
- Past returns and the rules of thumb used (e.g. 50/30/20, 4 % rule) do not guarantee future results.
- Consult a licensed professional before making significant financial decisions.

The software is provided "as is", without warranty of any kind, as stated in the [MIT License](LICENSE). The authors are not liable for any loss or damage arising from its use.

## License

MIT © Aljaž Eferl
