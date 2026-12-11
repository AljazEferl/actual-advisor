<div align="center">

<img src="public/icon.svg" width="72" alt="">

# actual-advisor

**Finančni svetovalec na lastnem strežniku, ki deluje nad [Actual Budget](https://actualbudget.org).**
Actual vodi knjige, svetovalec jih prebere in ti pove, kaj narediti naprej, da se znebiš dolgov in gradiš premoženje.

[English](README.md) · **Slovenščina**

![Licenca: MIT](https://img.shields.io/badge/licenca-MIT-0F766E)
![Node 22.18+](https://img.shields.io/badge/node-22.18%2B-14181B)
![Actual Budget 26.12](https://img.shields.io/badge/Actual%20Budget-26.12-4338CA)
![Lastni strežnik](https://img.shields.io/badge/lastni%20stre%C5%BEnik-da-C2410C)

</div>

> [!WARNING]
> **To ni finančni nasvet.** Svetovalec je izobraževalno orodje. Izračuni in nasveti so splošni, temeljijo samo na podatkih, ki jih vneseš sam, in so lahko napačni ali zastareli (davčne meje se vsako leto spremenijo). Ne upoštevajo tvojega celotnega položaja in ne nadomeščajo pooblaščenega finančnega, davčnega ali pravnega svetovalca. Za svoje odločitve odgovarjaš sam. Aplikacija vsakega uporabnika ob prvi uporabi prosi, da to potrdi. Glej [Izjava o omejitvi odgovornosti](#izjava-o-omejitvi-odgovornosti).

<p align="center"><img src="docs/screenshots/overview.png" alt="Pregled, premoženje, nasveti in potrditev, da to ni finančni nasvet"></p>

## Zakaj

Aplikacije za proračun pokažejo, kam je šel denar, redko pa povedo, kaj narediti naprej. actual-advisor to doda k Actual Budgetu. Actual ostane za račune, bančno sinhronizacijo, pravila in razporejanje, svetovalec pa iz tvojih številk naredi načrt.

## Funkcije

| | |
|---|---|
| **Pravilo 50/30/20** | Vsaka kategorija spada med *potrebe / želje / prihodnost* (po imenu skupine Potrebe / Želje / Prihodnost). Vsak mesec vidiš porabo glede na plan. |
| **Lestvica prioritet** | Mini rezerva → dragi dolgovi → rezerva za 3–6 mesecev → vlaganje 15 %+. Svetovalec prepozna, na kateri stopnici si. |
| **Načrt odplačila dolgov** | Simulacija plaz (avalanche) proti snežni kepi (snowball) po mesecih, z datumi odplačila, skupnimi obrestmi in učinkom dodatnih plačil. |
| **Neto premoženje** | Tekoči in varčevalni računi, dodatno pokojninsko zavarovanje, INR, naložbe in dolgovi, iz Actuala in ročno vnesenih sredstev. |
| **Slovenski davki** | Preostanek davčne olajšave za DPZ ter letna in skupna meja INR. |
| **Število FI** | Letni stroški × 25 (pravilo 4 %) in napredek. |
| **Knjižnica nasvetov** | Načela Clasona, Ramseyja, Warren/Tyagi, Sethija, Bogla/Collinsa, Housela in študije Trinity. Vsak nasvet ima *kaj / zakaj / kako* in osebna sporočila "naredi zdaj". |
| **Začetni vnos** | Računi, kategorije, proračun za mesec, ponavljajoča plačila in dolgovi iz ene JSON datoteke. |
| **Zasebnost** | Teče na tvojem strežniku. Actual samo bere, nobenih zunanjih zahtev, stroga CSP. |

## Hitri začetek (demo podatki)

```bash
npm install
npm run demo      # http://127.0.0.1:5007 (Windows, macOS, Linux)
npm test
npm run typecheck
```

## Zagon z Actualom

```bash
cp .env.example .env
docker compose up -d --build   # Actual :5006, svetovalec :5007
```

Na http://127.0.0.1:5006 nastavi Actual, nato v `.env` vpiši njegov **Sync ID** in geslo ter ponovno zaženi `docker compose up -d`. Brez Dockerja v `ACTUAL_SERVER_URL` vpiši naslov svojega Actual strežnika in zaženi `npm start`.

Različica `@actual-app/api` mora biti enaka različici Actual strežnika.

## Produkcija (Hetzner + Podman + Tailscale)

```
 telefon / računalnik ──Tailscale (HTTPS, samo tailnet)──┐
                                                          ▼
 VPS (Podman)  ┌── actual-server :5006 (127.0.0.1)
               │          ▲ @actual-app/api (samo branje)
               └── svetovalec :5007 (127.0.0.1) ── data/advisor.json
                         nočna varnostna kopija restic ──► Cloudflare R2 (šifrirano)
```

`sudo ./deploy/scripts/install.sh` nastavi Podman quadlete brez root pravic, Tailscale HTTPS in varnostne kopije. Celoten vodič po korakih: [docs/SETUP.sl.md](docs/SETUP.sl.md).

## Začetni vnos iz načrta

```bash
npm run seed -- seed/example.json --dry-run   # pokaže, kaj bi se spremenilo
npm run seed -- seed/example.json             # vnese
```

Skripta samo dodaja in obstoječe prepozna po imenu, zato je ponovni zagon varen. Zneski so v centih. Osebni načrti z imenom `seed/*.local.json` so izključeni iz gita.

## API

| Metoda | Pot | |
|---|---|---|
| GET | `/api/overview?month=YYYY-MM` | vse, kar potrebuje vmesnik |
| GET | `/api/config` | nastavitve, dolgovi, kategorije, računi |
| POST | `/api/debts/simulate` | `{ "extra": centi }` → plaz proti snežni kepi |
| PUT | `/api/debts`, `/api/assets`, `/api/buckets`, `/api/account-kinds`, `/api/settings` | shrani podatke svetovalca |
| POST | `/api/refresh` | takojšnja sinhronizacija z Actualom |

Vsi zneski so celi centi.

## Tehnologija

Node 22+ poganja TypeScript neposredno, brez koraka gradnje. Edina odvisnost je `@actual-app/api`. Vmesnik je PWA v čistem JavaScriptu s strogo varnostno politiko vsebine (CSP). Testi uporabljajo `node:test`, vključno z integracijskimi testi na pravem lokalnem Actual proračunu.

## Zasebnost

Tvoji finančni podatki ne zapustijo tvojega strežnika. Repozitorij vsebuje samo kodo. `data/`, `.env`, varnostne kopije in `seed/*.local.json` so izključeni iz gita.

## Izjava o omejitvi odgovornosti

actual-advisor je namenjen **izključno izobraževanju in informiranju** in **ni** finančni, naložbeni, davčni ali pravni nasvet. Nič v tej programski opremi ali dokumentaciji ni priporočilo za nakup, prodajo ali hrambo finančnega produkta ali za katerokoli finančno odločitev.

- Rezultati so odvisni samo od podatkov, ki jih vneseš, in od poenostavljenih modelov. Lahko so nepopolni, netočni ali zastareli.
- Davčne meje so preverjene samo za leto 2026 in jih je treba vsako leto posodobiti v `src/domain/tax-si.ts`.
- Pretekli donosi in uporabljena pravila (npr. 50/30/20, pravilo 4 %) ne zagotavljajo prihodnjih rezultatov.
- Pred pomembnimi finančnimi odločitvami se posvetuj s pooblaščenim strokovnjakom.

Programska oprema je na voljo "takšna, kot je", brez kakršnegakoli jamstva, kot določa [licenca MIT](LICENSE). Avtorji ne odgovarjajo za izgubo ali škodo, ki bi nastala zaradi njene uporabe.

## Licenca

MIT © Aljaž Eferl
