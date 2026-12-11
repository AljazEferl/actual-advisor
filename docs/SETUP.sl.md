# Actual Budget + svetovalec

Ta repo je **svetovalec**. Actual Budget je samostojen odprtokodni projekt (github.com/actualbudget/actual), ki ga ne spreminjamo. Uporabljamo njegovo uradno sliko `actualbudget/actual-server`, svetovalec pa iz nje bere podatke prek uradnega API-ja (samo branje).

- **Actual** (port 5006): vnos transakcij, računi, bančna sinhronizacija, kategorije, envelope proračun.
- **Svetovalec** (port 5007): 50/30/20, lestvica korakov, dolgovi, premoženje, davčne priložnosti, nasveti.

## Lokalno na svojem računalniku (Docker Desktop)

```powershell
copy .env.example .env
docker compose up -d --build
```

1. Odpri http://127.0.0.1:5006, nastavi geslo in ustvari proračun.
2. V Actual: Settings → Show advanced settings → kopiraj **Sync ID**.
3. V `.env` vpiši `ACTUAL_PASSWORD` in `ACTUAL_SYNC_ID`, nato `docker compose up -d` (svetovalec se ponovno zažene).
4. Odpri http://127.0.0.1:5007 — svetovalec zdaj kaže tvoje podatke iz Actual.

Brez Dockerja: Actual zaženi po navodilih na actualbudget.org, v `.env` nastavi `ACTUAL_SERVER_URL=http://127.0.0.1:5006`, nato `npm install` in `npm start` (`.env` se naloži samodejno).

---

# Namestitev na Hetzner (Rocky Linux + Podman)

Rezultat: Actual Budget in svetovalec tečeta na tvojem obstoječem Hetzner strežniku, dostopna sta **samo prek Tailscale** (HTTPS brez lastne domene), podatki se vsako noč šifrirano varnostno kopirajo na Cloudflare R2. Dodatnih stroškov ni.

| Storitev | Lokalno | Prek Tailscale |
|---|---|---|
| Actual Budget | `127.0.0.1:5006` | `https://<ime-strežnika>.<tailnet>.ts.net` |
| Svetovalec | `127.0.0.1:5007` | `https://<ime-strežnika>.<tailnet>.ts.net:8443` |

Poraba virov: ~300–400 MB RAM skupaj, kar CX23 (4 GB) zlahka prenese ob SignetMailu.

---

## 1. Tailscale

Na strežniku:

```bash
sudo dnf config-manager --add-repo https://pkgs.tailscale.com/stable/rhel/$(rpm -E %rhel)/tailscale.repo
sudo dnf -y install tailscale
sudo systemctl enable --now tailscaled
sudo tailscale up --ssh
```

V admin konzoli Tailscale (DNS) vklopi **MagicDNS** in **HTTPS Certificates**. Tailscale namesti tudi na telefon in prenosnik (isti račun).

## 2. Kloniraj repo

```bash
sudo dnf -y install git
git clone https://github.com/AljazEferl/actual-advisor.git
cd actual-advisor
```

## 3. Namestitev

```bash
sudo ./deploy/scripts/install.sh
```

Skripta:
- namesti `podman`, `restic` (EPEL), `tailscale`,
- ustvari sistemskega uporabnika `budget` (rootless Podman, `loginctl enable-linger`),
- ustvari `/srv/budget/{actual,advisor}` (pravice 700),
- zgradi sliko `localhost/actual-advisor`,
- namesti quadlete v `~budget/.config/containers/systemd/` in zažene `actual.service`,
- vklopi `podman-auto-update.timer` (Actual se posodablja sam znotraj različice v quadletu),
- nastavi `tailscale serve` za 443 → Actual in 8443 → svetovalec.

Prvi zagon svetovalca bo javil napako, ker še ni nastavljen — to je pričakovano.

## 4. Nastavi Actual

1. Odpri `https://<ime-strežnika>.<tailnet>.ts.net` (z naprave v tailnetu).
2. Nastavi geslo strežnika (zapiši ga v upravitelja gesel).
3. Ustvari proračun ali uvozi obstoječega (YNAB, CSV, …).
4. **Bančna sinhronizacija (neobvezno):** Settings → Bank sync → *Enable Banking* (brezplačno za osebno rabo, podpira slovenske banke). Navodila: actualbudget.org/docs/advanced/bank-sync.
5. Settings → *Show advanced settings* → kopiraj **Sync ID**.

Priporočena struktura kategorij (svetovalec jih zna sam razvrstiti po imenu):

| Skupina | Kategorije | Kupček |
|---|---|---|
| Stanovanje | Najemnina/kredit, Elektrika, Zavarovanja | Potrebe |
| Vsakdan | Hrana, Gorivo, Telefon/internet | Potrebe |
| Prosti čas | Restavracije, Hobiji, Naročnine, Oblačila | Želje |
| Prihodnost | Varčevanje, Dodatno odplačilo dolga, Vlaganje | Prihodnost |

Račune, kot so Modra, INR in ETF, dodaj kot **off-budget** račune (vrednost posodobiš ročno enkrat na mesec), ali pa jih vodi samo v svetovalcu pod *Ročna sredstva*.

## 5. Nastavi svetovalca

```bash
sudo nano /srv/budget/advisor.env
```

```ini
ACTUAL_SERVER_URL=http://actual:5006
ACTUAL_PASSWORD=<geslo iz koraka 4>
ACTUAL_SYNC_ID=<Sync ID>
DEMO=0
```

```bash
sudo ./deploy/scripts/install.sh      # ponovno: zgradi in zažene
sudo -u budget XDG_RUNTIME_DIR=/run/user/$(id -u budget) journalctl --user -u advisor -f
```

Odpri `https://<ime-strežnika>.<tailnet>.ts.net:8443`, pojdi v **Nastavitve** in:
1. preveri razvrstitev kategorij v kupčke in shrani,
2. preveri vrste računov (TRR, varčevalni, pokojninsko, INR, naložbe, dolg),
3. pri dolgovih klikni *Poveži* za vsak dolžniški račun in vnesi obrestno mero ter minimalni obrok,
4. vnesi bruto letno plačo (za mejo olajšave), letošnja vplačila v DPZ in podatke o INR.

Na telefonu v brskalniku izberi *Dodaj na začetni zaslon* — aplikacija se odpre kot PWA.

## 6. Varnostna kopija (Cloudflare R2, brezplačno do 10 GB)

1. Cloudflare → R2 → ustvari bucket `budget-backup`.
2. R2 → *Manage API tokens* → token z *Object Read & Write* samo za ta bucket.
3. Na strežniku:

```bash
sudo install -m 600 deploy/backup/restic.env.example /srv/budget/restic.env
sudo nano /srv/budget/restic.env           # ACCOUNT_ID, ključa, dolgo geslo
sudo systemctl enable --now budget-backup.timer
sudo systemctl start budget-backup.service  # prvi backup takoj
sudo journalctl -u budget-backup -n 50
```

**Geslo restic shrani v upravitelja gesel.** Brez njega backup ni mogoče obnoviti.

Obnova (test vsaj enkrat):

```bash
source /srv/budget/restic.env && export RESTIC_REPOSITORY RESTIC_PASSWORD AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_DEFAULT_REGION
restic snapshots
restic restore latest --target /tmp/restore-test
```

## 7. Utrjevanje strežnika

```bash
# Firewall: odprt samo SSH (in Tailscale). Actual/svetovalec poslušata le na 127.0.0.1.
sudo firewall-cmd --permanent --remove-service=cockpit 2>/dev/null || true
sudo firewall-cmd --permanent --add-service=ssh
sudo firewall-cmd --reload
sudo firewall-cmd --list-all

# SSH samo s ključem
sudo sed -i 's/^#\?PasswordAuthentication.*/PasswordAuthentication no/; s/^#\?PermitRootLogin.*/PermitRootLogin prohibit-password/' /etc/ssh/sshd_config
sudo systemctl reload sshd

# Samodejne varnostne posodobitve
sudo dnf -y install dnf-automatic
sudo sed -i 's/^upgrade_type.*/upgrade_type = security/; s/^apply_updates.*/apply_updates = yes/' /etc/dnf/automatic.conf
sudo systemctl enable --now dnf-automatic.timer

# SELinux naj ostane enforcing
getenforce
```

Dodatno: v Hetzner Cloud Firewall dovoli vhodno samo TCP 22 (ali niti tega, če uporabljaš `tailscale ssh`) in UDP 41641 za Tailscale. Preveri, da `ss -tlnp | grep -E '5006|5007'` kaže samo `127.0.0.1`.

## Začetni vnos (seed): računi, kategorije, proračun in dolgovi naenkrat

Namesto ročnega ustvarjanja računov in kategorij lahko enkrat zaženeš skripto, ki vse vnese iz JSON načrta. Dela samo dodajanje: nič ne briše, obstoječe račune in kategorije prepozna po imenu, ponovni zagon je varen.

1. Kopiraj `seed/example.json` v `seed/moj.local.json` (datoteke `*.local.json` git ignorira, ker vsebujejo tvoje zneske) in vpiši svoje. Vsi zneski so v **centih** (`150000` = 1.500,00 €). Za obstoječi račun lahko z `"reconcile": true` dodaš eno uskladitveno transakcijo na dejansko stanje.
2. Skripta potrebuje delujoč Actual in svetovalca (izpolnjen `advisor.env`). Najprej poženi **suhi zagon**, ki nič ne zapiše:

```bash
# Načrt pošlješ skozi stdin, da ne pristane v kontejnerju.
BUDGET_UID=$(id -u budget)
sudo -u budget XDG_RUNTIME_DIR=/run/user/$BUDGET_UID podman exec -i advisor \
  node src/seed/cli.ts - --dry-run < ~/moj.local.json
```

3. Če je izpis prav, ponovi brez `--dry-run`. Na koncu izpiše **To Budget** za izbrani mesec. Del `advisor` vnese dolgove, vrste računov in nastavitve prek API-ja svetovalca. Če svetovalec že ima dolgove, jih ne prepiše (dodaj `--force-advisor`).

Lokalno (brez kontejnerja): `npm run seed -- seed/moj.local.json --dry-run` z izpolnjenim `.env`.

Uskladitev stanja (`reconcile`) se izvede samo enkrat na račun. Skripta si to zapomni z opombo na transakciji, zato ponovni zagon nikoli ne prepiše tvojih pravih transakcij.

## Posodobitve

```bash
cd ~/actual-advisor && git pull
sudo ./deploy/scripts/install.sh
```

Ko dvigneš različico Actual v `deploy/quadlet/actual.container`, dvigni tudi `@actual-app/api` v `package.json` na isto različico (`npm install @actual-app/api@<verzija>`), sicer branje proračuna lahko ne uspe.

## Letna posodobitev (januar)

Davčne meje so v `src/domain/tax-si.ts`. Vsako leto dodaj vnos za novo leto (meja olajšave za DPZ, INR) iz uradnih virov FURS, nato `npm test`.

## Lokalni razvoj

```bash
node -v           # mora biti 22.18 ali novejši
npm install
npm run demo       # demo podatki (deluje tudi v PowerShellu)
npm run dev        # demo + samodejni restart ob spremembah
npm test
npm run typecheck
```

## Odpravljanje težav

| Težava | Rešitev |
|---|---|
| Svetovalec: "Manjka konfiguracija" | Nastavi `ACTUAL_*` v `/srv/budget/advisor.env` ali `DEMO=1`. |
| "Could not get remote files" / napaka pri prenosu | Napačen Sync ID ali geslo; preveri, da je `ACTUAL_SERVER_URL=http://actual:5006`. |
| Šifriran proračun | Nastavi `ACTUAL_E2E_PASSWORD`. |
| Actual se ne odpre (SharedArrayBuffer) | Actual potrebuje HTTPS — uporabi naslov `https://…ts.net`, ne IP. |
| Kategorija ni upoštevana v 50/30/20 | Nastavitve → kategoriji dodeli kupček (privzeto "Ne štej", če je ime neznano). |
