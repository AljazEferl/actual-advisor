// Svetovalec — vanilla JS frontend. All amounts from the API are integer cents.
const app = document.getElementById('app');
const state = { overview: null, config: null, extra: 15000, strategy: null, tipFilter: 'zate' };

const fmt = new Intl.NumberFormat('sl-SI', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const eur = (c) => fmt.format((c ?? 0) / 100);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const toCents = (v) => Math.round(Number(String(v).replace(/\./g, '').replace(',', '.')) * 100) || 0;
const fromCents = (c) => ((c ?? 0) / 100).toFixed(2).replace('.', ',');
const pct = (n) => `${Math.max(0, Math.min(100, n)).toFixed(0)}%`;
const monthName = (m) => new Date(`${m}-01T12:00:00`).toLocaleDateString('sl-SI', { month: 'long', year: 'numeric' });

async function api(path, opts = {}) {
  const res = await fetch(path, { ...opts, headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
  return body;
}

// Bars: widths are set via CSSOM (CSP forbids inline style attributes).
function paintBars() {
  app.querySelectorAll('[data-w]').forEach((el) => { el.style.width = el.dataset.w; });
}

const BUCKET_LABEL = { needs: 'Potrebe (50 %)', wants: 'Želje (30 %)', savings: 'Prihodnost (20 %)' };
const KIND_LABEL = { checking: 'Transakcijski', savings: 'Varčevalni', pension: 'Dodatno pokojninsko', inr: 'INR', investment: 'Naložbe', debt: 'Dolg', other: 'Drugo' };

function header(title) {
  const o = state.overview;
  const demo = o?.source === 'demo';
  return `<div class="head"><div><div class="muted">${o ? esc(monthName(o.month)) : ''}</div><h1>${esc(title)}</h1></div>
    ${!demo && o?.actualUrl ? `<a class="pill" href="${esc(o.actualUrl)}" target="_blank" rel="noopener">Odpri Actual ↗</a>` : `<span class="pill ${demo ? 'demo' : ''}">${demo ? 'Demo podatki' : 'Actual Budget'}</span>`}</div>`;
}

// ---------- Pregled ----------
function renderPregled() {
  const o = state.overview;
  const b = o.buckets;
  const bars = b.buckets.map((x) => {
    const over = x.over > 0;
    const w = x.plan > 0 ? (x.spent / x.plan) * 100 : 0;
    return `<div class="stack">
      <div class="row"><span>${BUCKET_LABEL[x.bucket]}</span><span class="${over ? 'neg' : 'muted'}">${eur(x.spent)} / ${eur(x.plan)}</span></div>
      <div class="bar"><span class="${over ? 'over' : x.bucket}" data-w="${pct(w)}"></span></div></div>`;
  }).join('');
  const overNote = b.buckets.filter((x) => x.over > 0).map((x) => `${BUCKET_LABEL[x.bucket].split(' ')[0]} so ${eur(x.over)} nad planom.`).join(' ');
  const L = o.ladder;
  const steps = L.steps.map((s) => `<span class="${s.done ? 'done' : s.n === L.current.n ? 'now' : ''}" title="${esc(s.title)}"></span>`).join('');
  // Skip advice that only repeats the ladder step shown right above it.
  const top = o.advice.find((a) => a.tipId !== 'baby-steps' && !a.message.includes(L.current.detail) && !L.current.detail.includes(a.message));
  app.innerHTML = `${header('Pregled')}
    <section class="card dark">
      <div class="row"><div><div class="muted">Neto prihodek ta mesec</div><div class="big">${eur(b.income)}</div></div>
      <div><div class="muted">Nerazporejeno</div><div class="mid accent">${eur(b.unassigned)}</div></div></div>
    </section>
    <section class="card">
      <div class="row"><h2>Pravilo 50/30/20</h2><span class="muted">porabljeno / plan</span></div>
      ${bars}
      ${overNote ? `<div class="note warn">${esc(overNote)}</div>` : '<div class="note">Vse v okviru plana.</div>'}
    </section>
    <section class="card">
      <div class="kicker">Tvoj naslednji korak · stopnica ${L.current.n} od 4</div>
      <div class="steps">${steps}</div>
      <div class="mid">${esc(L.current.title)}</div>
      <p class="muted">${esc(L.current.detail)}</p>
      ${top ? `<div class="advice">${esc(top.message)}</div>` : ''}
      <a href="#nasveti">Vsi nasveti za tebe →</a>
    </section>
    <a class="card" href="#premozenje"><div class="row"><h2>Neto premoženje</h2><span class="mid">${eur(o.netWorth.total)}</span></div>
      <div class="muted">Likvidno ${eur(o.netWorth.liquid)} · pokojnina ${eur(o.netWorth.retirement)} · naložbe ${eur(o.netWorth.invested)}</div></a>`;
  paintBars();
}

// ---------- Dolgovi ----------
async function renderDolgovi() {
  const o = state.overview;
  if (!o.debts.length) {
    app.innerHTML = `${header('Dolgovi')}<section class="card"><h2>Brez vnesenih dolgov</h2>
      <p class="muted">Dolgove (obrestno mero in minimalni obrok) dodaš v Nastavitvah. Račune tipa "Dolg" iz Actual lahko povežeš, da se stanje osvežuje samo.</p>
      <a href="#nastavitve">Odpri nastavitve →</a></section>`;
    return;
  }
  const sim = await api('/api/debts/simulate', { method: 'POST', body: JSON.stringify({ extra: state.extra }) });
  const strategy = state.strategy || sim.recommended;
  const r = sim[strategy];
  const total = o.debts.reduce((s, d) => s + d.balance, 0);
  const extras = [0, 5000, 15000, 30000];
  const payoff = new Map(r.payoffOrder.map((p) => [p.id, p.month]));
  const now = new Date();
  const when = (m) => new Date(now.getFullYear(), now.getMonth() + m, 1).toLocaleDateString('sl-SI', { month: 'short', year: 'numeric' });
  app.innerHTML = `${header('Dolgovi')}
    <section class="card dark"><div class="muted">Skupaj dolgov</div><div class="big">${eur(total)}</div>
      <div class="muted">${r.never ? 'S temi obroki se dolg ne zmanjšuje.' : `Brez dolgov: <b class="accent">${esc(when(r.months))}</b> (${r.months} mes.) · obresti ${eur(r.totalInterest)}`}</div></section>
    <section class="card">
      <h2>Metoda</h2>
      <div class="seg" role="group">
        <button data-strat="avalanche" aria-pressed="${strategy === 'avalanche'}">Avalanche</button>
        <button data-strat="snowball" aria-pressed="${strategy === 'snowball'}">Snowball</button>
      </div>
      <p class="muted">${strategy === 'avalanche' ? 'Najprej najvišja obrestna mera — najmanj obresti.' : 'Najprej najmanjši dolg — hitre zmage za motivacijo.'}
        Razlika v obrestih: <b>${eur(Math.abs(sim.interestSaved))}</b>${sim.recommended === strategy ? ' · <b>priporočeno</b>' : ''}.</p>
      <h2>Dodatno na mesec</h2>
      <div class="seg" role="group">${extras.map((e) => `<button data-extra="${e}" aria-pressed="${state.extra === e}">+${eur(e)}</button>`).join('')}</div>
    </section>
    <section class="card"><h2>Vrstni red odplačila</h2><div class="list">
      ${r.payoffOrder.map((p, i) => {
        const d = o.debts.find((x) => x.id === p.id);
        return `<div><span>${i + 1}. ${esc(p.name)}<br><span class="muted">${d ? `${eur(d.balance)} · ${String(d.apr).replace('.', ',')} % · min ${eur(d.minPayment)}` : ''}</span></span><span>${esc(when(payoff.get(p.id)))}</span></div>`;
      }).join('')}
    </div></section>`;
  app.querySelectorAll('[data-strat]').forEach((b) => b.addEventListener('click', () => { state.strategy = b.dataset.strat; renderDolgovi(); }));
  app.querySelectorAll('[data-extra]').forEach((b) => b.addEventListener('click', () => { state.extra = Number(b.dataset.extra); renderDolgovi(); }));
}

// ---------- Premoženje ----------
function renderPremozenje() {
  const o = state.overview;
  const nw = o.netWorth;
  const groups = ['checking', 'savings', 'pension', 'inr', 'investment', 'other', 'debt'];
  const accs = groups.flatMap((k) => o.accounts.filter((a) => a.kind === k));
  const { dpz, inr } = o.tax;
  const reservePct = o.reserve.target ? (o.reserve.have / o.reserve.target) * 100 : 0;
  const fiPct = o.fi.target ? (o.fi.have / o.fi.target) * 100 : 0;
  app.innerHTML = `${header('Premoženje')}
    <section class="card dark"><div class="muted">Neto premoženje</div><div class="big">${eur(nw.total)}</div>
      <div class="muted">Likvidno ${eur(nw.liquid)} · pokojnina ${eur(nw.retirement)} · naložbe ${eur(nw.invested)} · dolgovi ${eur(nw.debts)}</div></section>
    <section class="card"><h2>Računi</h2><div class="list">
      ${accs.map((a) => `<div><span>${esc(a.name)}<br><span class="muted">${KIND_LABEL[a.kind]}${a.source === 'manual' ? ' · ročno' : ''}</span></span><span class="${a.balance < 0 ? 'neg' : ''}">${eur(a.balance)}</span></div>`).join('')}
    </div></section>
    <section class="card"><h2>Rezerva za nujne primere</h2>
      <div class="row"><span class="muted">${eur(o.reserve.have)} od ${eur(o.reserve.target)}</span><span>${pct(reservePct)}</span></div>
      <div class="bar"><span data-w="${pct(reservePct)}"></span></div></section>
    <section class="card"><h2>Davčne priložnosti ${esc(o.month.slice(0, 4))}</h2>
      <div class="stack"><div class="row"><span>Dodatno pokojninsko (olajšava)</span><span class="muted">${eur(dpz.paid)} / ${eur(dpz.limit)}</span></div>
        <div class="bar"><span class="savings" data-w="${pct(dpz.limit ? (dpz.paid / dpz.limit) * 100 : 0)}"></span></div>
        <p class="muted">Še ${eur(dpz.remaining)} lahko vplačaš do 31. 12. in znižaš dohodnino${dpz.basedOnGross ? ' (meja 5,844 % bruto plače)' : ''}.</p></div>
      <div class="stack"><div class="row"><span>INR (letni limit)</span><span class="muted">${eur(inr.paidThisYear)} / ${eur(inr.yearCap)}</span></div>
        <div class="bar"><span class="savings" data-w="${pct(inr.yearCap ? (inr.paidThisYear / inr.yearCap) * 100 : 0)}"></span></div>
        <p class="muted">${inr.opened ? `Letos še ${eur(inr.remainingThisYear)}; skupaj še ${eur(inr.remainingTotal)} do ${eur(inr.totalCap)}.` : 'INR še ni označen kot odprt (Nastavitve). Prvo leto do 20.000 €, nato 5.000 €/leto.'}</p></div>
    </section>
    <section class="card"><h2>Številka finančne neodvisnosti</h2>
      <div class="row"><span class="muted">${eur(o.fi.have)} od ${eur(o.fi.target)}</span><span>${(fiPct || 0).toFixed(1).replace('.', ',')} %</span></div>
      <div class="bar"><span data-w="${pct(fiPct)}"></span></div>
      <p class="muted">Letni stroški × 25 (pravilo 4 %). Šteje pokojninsko + naložbe.</p></section>`;
  paintBars();
}

// ---------- Nasveti ----------
function renderNasveti() {
  const o = state.overview;
  const mine = new Map();
  for (const a of o.advice) { if (!mine.has(a.tipId)) mine.set(a.tipId, []); mine.get(a.tipId).push(a.message); }
  const f = state.tipFilter;
  const tips = o.tips.filter((t) => (f === 'zate' ? mine.has(t.id) : f === 'vse' ? true : t.cat === f));
  const filters = [['zate', 'Za tebe'], ['osnove', 'Osnove'], ['dolgovi', 'Dolgovi'], ['vlaganje', 'Vlaganje'], ['vse', 'Vse']];
  app.innerHTML = `${header('Nasveti')}
    <div class="note warn">Splošni izobraževalni nasveti, ne finančni nasvet. Pred večjo odločitvijo se posvetuj s strokovnjakom.</div>
    <div class="seg" role="group">${filters.map(([k, l]) => `<button data-f="${k}" aria-pressed="${f === k}">${l}</button>`).join('')}</div>
    <section class="card">
      ${tips.map((t) => `<article class="tip">
        <h3>${esc(t.title)}${mine.has(t.id) ? '<span class="badge">ZATE</span>' : ''}</h3>
        <div class="muted">${esc(t.source)}</div>
        ${(mine.get(t.id) || []).map((m) => `<div class="advice">${esc(m)}</div>`).join('')}
        <dl><dt>Kaj</dt><dd>${esc(t.what)}</dd><dt>Zakaj</dt><dd>${esc(t.why)}</dd><dt>Kako</dt><dd>${esc(t.how)}</dd></dl>
      </article>`).join('') || '<p class="muted">Ni nasvetov v tej skupini.</p>'}
    </section>
    <p class="muted">Splošni izobraževalni nasveti, ne osebno finančno svetovanje.</p>`;
  app.querySelectorAll('[data-f]').forEach((b) => b.addEventListener('click', () => { state.tipFilter = b.dataset.f; renderNasveti(); }));
}

// ---------- Nastavitve ----------
async function renderNastavitve() {
  const c = state.config = await api('/api/config');
  const s = c.settings;
  const opt = (map, sel) => Object.entries(map).map(([k, l]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${l}</option>`).join('');
  const BUCKETS = { needs: 'Potrebe', wants: 'Želje', savings: 'Prihodnost', ignore: 'Ne štej' };
  const debtRow = (d) => `<div class="grid3" data-debt="${esc(d.id)}">
      <label>Ime<input name="name" value="${esc(d.name)}" maxlength="120"></label>
      <label>Obresti %<input name="apr" inputmode="decimal" value="${String(d.apr).replace('.', ',')}"></label>
      <label>Obrok €<input name="min" inputmode="decimal" value="${fromCents(d.minPayment)}"></label>
      <button class="x" data-del aria-label="Odstrani">×</button>
      <label class="${c.accounts.some((a) => a.id === d.id) ? 'muted' : ''}">Stanje €<input name="balance" inputmode="decimal" value="${fromCents(d.balance)}" ${c.accounts.some((a) => a.id === d.id) ? 'disabled title="Stanje iz Actual"' : ''}></label>
    </div>`;
  const debtAccounts = c.accounts.filter((a) => a.kind === 'debt' && !c.debts.some((d) => d.id === a.id));
  app.innerHTML = `${header('Nastavitve')}
    <section class="card"><h2>Osnovno</h2>
      <div class="grid2">
        <label>Bruto letna plača €<input id="gross" inputmode="decimal" value="${s.grossAnnualSalary ? fromCents(s.grossAnnualSalary) : ''}" placeholder="za mejo olajšave"></label>
        <label>Mini rezerva €<input id="starter" inputmode="decimal" value="${fromCents(s.starterReserve)}"></label>
        <label>Rezerva (mesecev)<input id="months" type="number" min="1" max="24" value="${s.emergencyMonths}"></label>
        <label>Drag dolg nad %<input id="expApr" inputmode="decimal" value="${String(s.expensiveDebtApr).replace('.', ',')}"></label>
        <label>Cilj vlaganja %<input id="invPct" type="number" min="0" max="100" value="${s.investTargetPct}"></label>
        <label>Letos vplačano v DPZ €<input id="dpzPaid" inputmode="decimal" value="${fromCents(s.pensionPaidThisYear)}"></label>
        <label>INR odprt leta<input id="inrYear" type="number" min="2026" max="2100" value="${s.inrOpenedYear ?? ''}"></label>
        <label>INR letos vplačano €<input id="inrYearPaid" inputmode="decimal" value="${fromCents(s.inrPaidThisYear)}"></label>
        <label>INR skupaj vplačano €<input id="inrTotal" inputmode="decimal" value="${fromCents(s.inrPaidTotal)}"></label>
      </div>
      <button class="primary" id="saveSettings">Shrani</button>
    </section>
    <section class="card"><h2>Dolgovi</h2>
      <p class="muted">Za vsak dolg vnesi obrestno mero in minimalni obrok. Dolgovi, povezani z računom v Actual, se osvežujejo sami.</p>
      <div id="debts" class="stack">${c.debts.map(debtRow).join('')}</div>
      <div class="row">
        ${debtAccounts.length ? `<select id="linkAcc">${debtAccounts.map((a) => `<option value="${esc(a.id)}">${esc(a.name)} (${eur(a.balance)})</option>`).join('')}</select><button class="ghost" id="linkDebt">Poveži</button>` : ''}
        <button class="ghost" id="addDebt">+ Ročni dolg</button>
      </div>
      <button class="primary" id="saveDebts">Shrani dolgove</button>
    </section>
    <section class="card"><h2>Kategorije → kupčki 50/30/20</h2>
      <p class="muted">Predlogi so ugibanje po imenu (označeni z *). Preveri in shrani.</p>
      <div id="cats">${c.categories.filter((x) => !x.isIncome).map((x) => `<div class="maprow"><span>${esc(x.group)} · ${esc(x.name)}${x.guessed ? ' *' : ''}</span>
        <select data-cat="${esc(x.id)}">${opt(BUCKETS, x.bucket)}</select></div>`).join('')}</div>
      <button class="primary" id="saveCats">Shrani kategorije</button>
    </section>
    <section class="card"><h2>Vrste računov</h2>
      <div id="accs">${c.accounts.filter((a) => a.source !== 'manual').map((a) => `<div class="maprow"><span>${esc(a.name)}</span>
        <select data-acc="${esc(a.id)}">${opt(KIND_LABEL, a.kind)}</select></div>`).join('')}</div>
      <button class="primary" id="saveAccs">Shrani vrste</button>
    </section>
    <section class="card"><h2>Ročna sredstva</h2>
      <p class="muted">Za premoženje, ki ga ne vodiš v Actual (npr. stanje pri Modri, vrednost ETF).</p>
      <div id="assets" class="stack">${c.manualAssets.map((m) => `<div class="grid3" data-asset="${esc(m.id)}">
        <label>Ime<input name="name" value="${esc(m.name)}"></label>
        <label>Vrsta<select name="kind">${opt(KIND_LABEL, m.kind)}</select></label>
        <label>Stanje €<input name="balance" inputmode="decimal" value="${fromCents(m.balance)}"></label>
        <button class="x" data-del aria-label="Odstrani">×</button></div>`).join('')}</div>
      <div class="row"><button class="ghost" id="addAsset">+ Dodaj</button><button class="primary" id="saveAssets">Shrani sredstva</button></div>
    </section>
    <section class="card"><button class="ghost" id="refresh">Osveži iz Actual</button><span id="msg" class="muted"></span></section>`;

  const msg = (t) => { document.getElementById('msg').textContent = t; };
  const wrap = (fn) => async () => { try { await fn(); state.overview = null; msg('Shranjeno.'); toast('Shranjeno'); } catch (e) { toast(e.message, true); } };
  const val = (id) => document.getElementById(id).value;

  app.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => b.parentElement.remove()));
  document.getElementById('saveSettings').addEventListener('click', wrap(() => api('/api/settings', { method: 'PUT', body: JSON.stringify({
    grossAnnualSalary: val('gross').trim() ? toCents(val('gross')) : null,
    starterReserve: toCents(val('starter')),
    emergencyMonths: Number(val('months')),
    expensiveDebtApr: Number(val('expApr').replace(',', '.')),
    investTargetPct: Number(val('invPct')),
    pensionPaidThisYear: toCents(val('dpzPaid')),
    inrOpenedYear: val('inrYear') ? Number(val('inrYear')) : null,
    inrPaidThisYear: toCents(val('inrYearPaid')),
    inrPaidTotal: toCents(val('inrTotal')),
  }) })));
  const debtsBox = document.getElementById('debts');
  const addDebtRow = (d) => {
    debtsBox.insertAdjacentHTML('beforeend', debtRow(d));
    debtsBox.lastElementChild.querySelector('[data-del]').addEventListener('click', (e) => e.target.parentElement.remove());
  };
  document.getElementById('addDebt').addEventListener('click', () => addDebtRow({ id: `manual-${crypto.randomUUID()}`, name: 'Nov dolg', apr: 0, minPayment: 0, balance: 0 }));
  document.getElementById('linkDebt')?.addEventListener('click', () => {
    const a = c.accounts.find((x) => x.id === val('linkAcc'));
    if (a) addDebtRow({ id: a.id, name: a.name, apr: 0, minPayment: 0, balance: Math.abs(a.balance) });
  });
  document.getElementById('saveDebts').addEventListener('click', wrap(() => api('/api/debts', { method: 'PUT', body: JSON.stringify(
    [...debtsBox.querySelectorAll('[data-debt]')].map((r) => ({
      id: r.dataset.debt,
      name: r.querySelector('[name=name]').value || 'Dolg',
      apr: Number(r.querySelector('[name=apr]').value.replace(',', '.')) || 0,
      minPayment: toCents(r.querySelector('[name=min]').value),
      balance: Math.abs(toCents(r.querySelector('[name=balance]').value)),
    })),
  ) })));
  document.getElementById('saveCats').addEventListener('click', wrap(() => api('/api/buckets', { method: 'PUT', body: JSON.stringify(
    Object.fromEntries([...app.querySelectorAll('[data-cat]')].map((s) => [s.dataset.cat, s.value])),
  ) })));
  document.getElementById('saveAccs').addEventListener('click', wrap(() => api('/api/account-kinds', { method: 'PUT', body: JSON.stringify(
    Object.fromEntries([...app.querySelectorAll('[data-acc]')].map((s) => [s.dataset.acc, s.value])),
  ) })));
  const assetsBox = document.getElementById('assets');
  document.getElementById('addAsset').addEventListener('click', () => {
    assetsBox.insertAdjacentHTML('beforeend', `<div class="grid3" data-asset="m-${crypto.randomUUID()}">
      <label>Ime<input name="name" value="Novo sredstvo"></label><label>Vrsta<select name="kind">${opt(KIND_LABEL, 'pension')}</select></label>
      <label>Stanje €<input name="balance" inputmode="decimal" value="0,00"></label><button class="x" data-del aria-label="Odstrani">×</button></div>`);
    assetsBox.lastElementChild.querySelector('[data-del]').addEventListener('click', (e) => e.target.parentElement.remove());
  });
  document.getElementById('saveAssets').addEventListener('click', wrap(() => api('/api/assets', { method: 'PUT', body: JSON.stringify(
    [...assetsBox.querySelectorAll('[data-asset]')].map((r) => ({
      id: r.dataset.asset, name: r.querySelector('[name=name]').value || 'Sredstvo', kind: r.querySelector('[name=kind]').value, balance: toCents(r.querySelector('[name=balance]').value),
    })),
  ) })));
  document.getElementById('refresh').addEventListener('click', wrap(() => api('/api/refresh', { method: 'POST', body: '{}' })));
}

function toast(text, isErr = false) {
  const el = document.createElement('div');
  el.className = isErr ? 'err' : 'note';
  el.textContent = text;
  app.prepend(el);
  setTimeout(() => el.remove(), 3000);
}

const ROUTES = { pregled: renderPregled, dolgovi: renderDolgovi, premozenje: renderPremozenje, nasveti: renderNasveti, nastavitve: renderNastavitve };

async function route() {
  const tab = (location.hash.slice(1) || 'pregled');
  const render = ROUTES[tab] || renderPregled;
  document.querySelectorAll('.tabs a').forEach((a) => a.setAttribute('aria-current', a.dataset.tab === tab ? 'page' : 'false'));
  try {
    if (!state.overview) state.overview = await api('/api/overview');
    await render();
    window.scrollTo(0, 0);
  } catch (e) {
    app.innerHTML = `<div class="err">Napaka: ${esc(e.message)}</div><p class="muted">Preveri, ali Actual strežnik teče in ali so nastavitve v .env pravilne.</p>`;
  }
}

// ---------- Not-financial-advice consent ----------
// Shown on first visit (per browser) and from the footer link. Bump the version
// when the text changes materially so everyone sees it again.
const DISCLAIMER_KEY = 'advisor.disclaimer.v1';
function disclaimerAccepted() {
  try { return localStorage.getItem(DISCLAIMER_KEY) !== null; } catch { return false; }
}
function openDisclaimer(required) {
  const dlg = document.getElementById('disclaimer');
  const box = document.getElementById('disc-ok');
  const btn = document.getElementById('disc-continue');
  box.checked = !required;
  btn.disabled = required;
  box.onchange = () => { btn.disabled = !box.checked; };
  // While consent is missing, Esc must not dismiss the dialog.
  dlg.oncancel = (e) => { if (required) e.preventDefault(); };
  dlg.onclose = () => {
    if (!box.checked) return;
    try { localStorage.setItem(DISCLAIMER_KEY, new Date().toISOString()); } catch { /* private mode: ask again next time */ }
  };
  dlg.showModal();
}
document.querySelector('[data-open-disclaimer]').addEventListener('click', () => openDisclaimer(false));

window.addEventListener('hashchange', route);
route();
if (!disclaimerAccepted()) openDisclaimer(true);
