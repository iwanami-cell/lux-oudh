/* =========================================================
   Lux Oudh — main page
   ========================================================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/* ---------- environment ---------- */
const mqReduce = matchMedia('(prefers-reduced-motion: reduce)');
let REDUCE = mqReduce.matches;
mqReduce.addEventListener('change', (e) => (REDUCE = e.matches));

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/* ---------- theme (light / dark) ---------- */
const root = document.documentElement;
const themeBtn = $('#themeBtn');
const themeMeta = document.querySelector('meta[name="theme-color"]');
const isLight = () => root.dataset.theme === 'light';
const themeLabel = (t) => `Switch to ${t === 'light' ? 'dark' : 'light'} mode`;

function paintThemeLabel() {
  const t = isLight() ? 'light' : 'dark';
  themeBtn.setAttribute('aria-label', themeLabel(t));
  themeBtn.title = themeLabel(t);
  if (themeMeta) themeMeta.setAttribute('content', t === 'light' ? '#f5f3ee' : '#000000');
}

function applyTheme(next) {
  root.dataset.theme = next;
  try { localStorage.setItem('luxoudh-theme', next); } catch (e) { /* private mode */ }
  paintThemeLabel();
}

themeBtn.addEventListener('click', () => {
  const next = isLight() ? 'dark' : 'light';
  if (typeof document.startViewTransition === 'function' && !REDUCE) {
    const r = themeBtn.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const tr = Math.hypot(Math.max(cx, innerWidth - cx), Math.max(cy, innerHeight - cy));
    root.style.setProperty('--tx', `${cx}px`);
    root.style.setProperty('--ty', `${cy}px`);
    root.style.setProperty('--tr', `${tr}px`);
    document.startViewTransition(() => applyTheme(next));
  } else {
    root.classList.add('theme-anim');
    applyTheme(next);
    setTimeout(() => root.classList.remove('theme-anim'), 520);
  }
});

paintThemeLabel();

/* Apple's exponential-decay momentum projection */
const project = (v, decel = 0.998) => (v / 1000) * decel / (1 - decel);

/* Progressive resistance past a boundary */
const rubberband = (overshoot, dimension, constant = 0.55) =>
  (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));

/* ---------- spring engine ---------- */
const running = new Set();
let rafId = 0;

function tick(now) {
  let alive = false;
  for (const s of running) {
    if (s.step(now)) alive = true;
    else running.delete(s);
  }
  rafId = alive ? requestAnimationFrame(tick) : 0;
}
const wake = (s) => {
  running.add(s);
  if (!rafId) rafId = requestAnimationFrame(tick);
};

class Spring {
  constructor(value = 0, { response = 0.4, damping = 1 } = {}) {
    this.value = value;
    this.target = value;
    this.velocity = 0;
    this.response = response;
    this.damping = damping;
    this.subs = [];
    this.t = 0;
    this.doneCb = null;
  }
  get k() { return (2 * Math.PI / this.response) ** 2; }
  get c() { return (4 * Math.PI * this.damping) / this.response; }

  sub(fn) { this.subs.push(fn); fn(this.value, this.velocity); return this; }
  emit() { for (const f of this.subs) f(this.value, this.velocity); }

  set(target, { velocity, response, damping, done } = {}) {
    this.target = target;
    this.doneCb = done || null;
    if (velocity !== undefined) this.velocity = velocity;
    if (response !== undefined) this.response = response;
    if (damping !== undefined) this.damping = damping;
    if (REDUCE) {
      this.value = target; this.velocity = 0; this.emit();
      const cb = this.doneCb; this.doneCb = null; if (cb) cb();
      return;
    }
    this.t = performance.now();
    wake(this);
  }

  jump(v) {
    this.value = v; this.target = v; this.velocity = 0; this.emit();
  }

  step(now) {
    const dt = clamp((now - this.t) / 1000, 0, 1 / 20) || 1 / 60;
    this.t = now;
    let rem = dt;
    const k = this.k, c = this.c;
    while (rem > 0) {
      const h = Math.min(rem, 1 / 240);
      rem -= h;
      const a = -k * (this.value - this.target) - c * this.velocity;
      this.velocity += a * h;
      this.value += this.velocity * h;
    }
    if (Math.abs(this.value - this.target) < 0.05 && Math.abs(this.velocity) < 0.5) {
      this.value = this.target;
      this.velocity = 0;
      this.emit();
      const cb = this.doneCb; this.doneCb = null; if (cb) cb();
      return false;
    }
    this.emit();
    return true;
  }
}

/* ---------- velocity tracking ---------- */
class Velocity {
  constructor() { this.s = []; }
  add(x, t) {
    this.s.push({ x, t });
    while (this.s.length > 2 && this.s[0].t < t - 110) this.s.shift();
  }
  get() {
    if (this.s.length < 2) return 0;
    const a = this.s[0], b = this.s[this.s.length - 1];
    if (performance.now() - b.t > 80) return 0;   // the finger had stopped
    const dt = (b.t - a.t) / 1000;
    return dt > 0 ? (b.x - a.x) / dt : 0;
  }
  clear() { this.s.length = 0; }
}

/* =========================================================
   currency — every price is stored in USD and converted on display
   ========================================================= */
const CURRENCIES = [
  { code: 'USD', name: 'US dollar', rate: 1 },
  { code: 'EUR', name: 'Euro', rate: 0.92 },
  { code: 'GBP', name: 'Pound sterling', rate: 0.79 },
  { code: 'AED', name: 'UAE dirham', rate: 3.67 },
  { code: 'SAR', name: 'Saudi riyal', rate: 3.75 },
  { code: 'QAR', name: 'Qatari riyal', rate: 3.64 },
  { code: 'KWD', name: 'Kuwaiti dinar', rate: 0.31 },
  { code: 'OMR', name: 'Omani rial', rate: 0.385 },
  { code: 'BHD', name: 'Bahraini dinar', rate: 0.376 },
  { code: 'EGP', name: 'Egyptian pound', rate: 48 },
  { code: 'TRY', name: 'Turkish lira', rate: 34 },
  { code: 'INR', name: 'Indian rupee', rate: 84 },
  { code: 'PKR', name: 'Pakistani rupee', rate: 278 },
  { code: 'JPY', name: 'Japanese yen', rate: 150 },
  { code: 'CNY', name: 'Chinese yuan', rate: 7.2 },
  { code: 'HKD', name: 'Hong Kong dollar', rate: 7.8 },
  { code: 'SGD', name: 'Singapore dollar', rate: 1.34 },
  { code: 'AUD', name: 'Australian dollar', rate: 1.5 },
  { code: 'CAD', name: 'Canadian dollar', rate: 1.36 },
  { code: 'CHF', name: 'Swiss franc', rate: 0.88 },
  { code: 'ZAR', name: 'South African rand', rate: 18 },
  { code: 'BRL', name: 'Brazilian real', rate: 5.4 },
  { code: 'MXN', name: 'Mexican peso', rate: 17 },
  { code: 'KRW', name: 'South Korean won', rate: 1330 },
  { code: 'MYR', name: 'Malaysian ringgit', rate: 4.7 },
  { code: 'IDR', name: 'Indonesian rupiah', rate: 15800 },
  { code: 'THB', name: 'Thai baht', rate: 36 },
];

let currency = CURRENCIES[0];
try {
  const saved = localStorage.getItem('luxoudh-currency');
  const match = CURRENCIES.find((c) => c.code === saved);
  if (match) currency = match;
} catch (e) { /* private mode */ }

const fmts = new Map();
function fmtFor(code) {
  let f = fmts.get(code);
  if (!f) {
    f = new Intl.NumberFormat(undefined, {
      style: 'currency', currency: code, maximumFractionDigits: 0,
    });
    fmts.set(code, f);
  }
  return f;
}
const money = { format: (usd) => fmtFor(currency.code).format(usd * currency.rate) };

const curBtn = $('#curBtn');
const curCode = $('#curCode');
const curPop = $('#curPop');
let curOpen = false;

const popS = new Spring(0, { response: 0.3, damping: 0.86 });
popS.sub((v) => {
  curPop.style.opacity = v;
  curPop.style.transform = `translate3d(0,${(1 - v) * -8}px,0) scale(${0.96 + 0.04 * v})`;
  curPop.style.pointerEvents = curOpen ? 'auto' : 'none';
});

function renderCurList() {
  curPop.innerHTML = `
    <div class="cur-head">Currency<span>Indicative rates</span></div>
    <div class="cur-grid">${CURRENCIES.map((c) => `
      <button class="cur-opt" role="option" data-cur="${c.code}" aria-selected="${c.code === currency.code}" title="${c.name}">
        <b>${c.code}</b><span>${c.name}</span>
        <i class="tickmark" aria-hidden="true">✓</i>
      </button>`).join('')}</div>`;
}

function paintCurrency() {
  curCode.textContent = currency.code;
  curBtn.setAttribute('aria-label', `Currency: ${currency.name}. Change currency`);
  paintStaticAmounts();
}

function paintStaticAmounts() {
  const from = money.format(420);
  const hero = $('#heroFrom');
  const info = $('#infoFrom');
  const free = $('#freeAt');
  if (hero) hero.textContent = from;
  if (info) info.textContent = `From ${from}`;
  if (free) free.textContent = money.format(150);
  if (profileOpen) renderProfilePop();
}

function openCurPop(open) {
  curOpen = open;
  curBtn.setAttribute('aria-expanded', String(open));
  if (open) {
    renderCurList();
    curPop.hidden = false;
    popS.jump(0);
    requestAnimationFrame(() => popS.set(1));
    const sel = curPop.querySelector('[aria-selected="true"]');
    if (sel) sel.focus({ preventScroll: true });
  } else {
    popS.set(0, { done: () => { curPop.hidden = true; } });
  }
}

function setCurrency(code) {
  const next = CURRENCIES.find((c) => c.code === code);
  if (!next || next === currency) { openCurPop(false); return; }
  currency = next;
  try { localStorage.setItem('luxoudh-currency', next.code); } catch (e) { /* ignore */ }
  paintCurrency();
  renderRail();
  renderCards({ animate: false });
  render();
  openCurPop(false);
  curBtn.focus({ preventScroll: true });
}

curBtn.addEventListener('click', (e) => { e.stopPropagation(); openCurPop(!curOpen); });
curPop.addEventListener('click', (e) => {
  const opt = e.target.closest('[data-cur]');
  if (opt) setCurrency(opt.dataset.cur);
});
document.addEventListener('click', (e) => {
  if (!curOpen) return;
  if (e.target.closest('.cur')) return;
  openCurPop(false);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && curOpen) {
    openCurPop(false);
    curBtn.focus({ preventScroll: true });
  }
});

/* =========================================================
   profile capsule — dummy account details
   ========================================================= */
const PROFILE = {
  name: 'Adil Karim',
  initials: 'AK',
  email: 'adil.karim@example.com',
  phone: '+971 50 123 4567',
  tier: 'Gold',
  nextTier: 'Platinum',
  since: '2021',
  orders: 12,
  points: 2480,
  pointsToNext: 520,
  credit: 86,
  shipTo: 'Al Barsha 2, Dubai',
  card: 'Visa ···· 4242',
  recent: [
    { id: 'LX-2041', item: 'Royal Oud Noir · 100 ml', total: 598, state: 'Paid' },
    { id: 'LX-1985', item: 'Bakhoor Muattar · 60 g', total: 108, state: 'Delivered' },
  ],
};

const profileBtn = $('#profileBtn');
const profileBtnMobile = $('#profileBtnMobile');
const profilePop = $('#profilePop');
let profileOpen = false;
let ppOrigin = profileBtn;

const ppS = new Spring(0, { response: 0.3, damping: 0.86 });
ppS.sub((v) => {
  profilePop.style.opacity = v;
  profilePop.style.transform =
    `translate3d(${(1 - v) * -8}px,${(1 - v) * 6}px,0) scale(${0.97 + 0.03 * v})`;
  profilePop.style.pointerEvents = profileOpen ? 'auto' : 'none';
});

function renderProfilePop() {
  const p = PROFILE;
  const pct = Math.round((p.points / (p.points + p.pointsToNext)) * 100);
  profilePop.innerHTML = `
    <div class="pp-head">
      <span class="pp-avatar">${p.initials}</span>
      <span class="pp-id"><b>${p.name}</b><em>${p.email}</em></span>
      <span class="pp-tier">${p.tier}</span>
    </div>
    <div class="pp-stats">
      <div><b>${p.orders}</b><span>Orders</span></div>
      <div><b>${p.points.toLocaleString('en-US')}</b><span>Points</span></div>
      <div><b>${money.format(p.credit)}</b><span>Credit</span></div>
    </div>
    <div class="pp-progress">
      <p><span>${p.pointsToNext} points to ${p.nextTier}</span><span>${pct}%</span></p>
      <div class="pp-bar"><i style="--w:${pct}%"></i></div>
    </div>
    <div class="pp-list">
      <div class="pp-row"><span>Member since</span><b>${p.since}</b></div>
      <div class="pp-row"><span>Phone</span><b>${p.phone}</b></div>
      <div class="pp-row"><span>Ships to</span><b>${p.shipTo}</b></div>
      <div class="pp-row"><span>Payment</span><b>${p.card}</b></div>
    </div>
    <div class="pp-recent">
      <p class="pp-label">Recent orders</p>
      ${p.recent.map((o) => `
        <div class="pp-order">
          <span class="oid">${o.id}</span>
          <span class="oitem">${o.item}</span>
          <span class="osum">${money.format(o.total)}</span>
          <span class="ostate${o.state === 'Paid' ? ' is-pending' : ''}">${o.state}</span>
        </div>`).join('')}
    </div>
    <div class="pp-actions">
      <button class="chip" data-pp="settings">Account settings</button>
      <button class="chip" data-pp="signout">Sign out</button>
    </div>
    <p class="pp-note" id="ppNote"></p>`;
}

function placeProfilePop() {
  const origin = ppOrigin || profileBtn;
  const r = origin.getBoundingClientRect();
  const w = Math.min(336, innerWidth - 24);
  profilePop.style.width = `${w}px`;

  // horizontal: align with the origin, clamped into the viewport
  let left = r.left;
  if (r.left + w > innerWidth - 12) left = r.right - w;
  left = Math.max(12, Math.min(left, innerWidth - w - 12));
  profilePop.style.left = `${left}px`;

  // vertical: below the origin, flip above when there is no room
  const h = profilePop.offsetHeight;
  let top = r.bottom + 10;
  let flipped = false;
  if (top + h > innerHeight - 12) {
    top = r.top - h - 10;
    flipped = true;
  }
  top = Math.max(12, Math.min(top, Math.max(12, innerHeight - h - 12)));
  profilePop.style.top = `${top}px`;
  profilePop.style.bottom = 'auto';
  profilePop.style.transformOrigin = `${left > r.left ? '100%' : '0'} ${flipped ? '100%' : '0'}`;
}

function openProfilePop(open, origin) {
  if (origin) ppOrigin = origin;
  profileOpen = open;
  [profileBtn, profileBtnMobile].forEach((b) => {
    if (b) b.setAttribute('aria-expanded', String(open && b === (ppOrigin || profileBtn)));
  });
  if (open) {
    renderProfilePop();
    profilePop.hidden = false;
    placeProfilePop();
    ppS.jump(0);
    requestAnimationFrame(() => ppS.set(1));
    const first = profilePop.querySelector('button');
    if (first) first.focus({ preventScroll: true });
  } else {
    ppS.set(0, { done: () => { profilePop.hidden = true; } });
  }
}

profileBtn.addEventListener('click', (e) => { e.stopPropagation(); openProfilePop(!profileOpen, profileBtn); });
profileBtnMobile.addEventListener('click', (e) => {
  e.stopPropagation();
  openProfilePop(!profileOpen, profileBtnMobile);
});

profilePop.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-pp]');
  if (!btn) return;
  const note = $('#ppNote');
  if (!note) return;
  note.textContent = btn.dataset.pp === 'settings'
    ? 'Account settings is a placeholder in this demo.'
    : 'Sign out is disabled — this is a demo account.';
});

document.addEventListener('click', (e) => {
  if (!profileOpen) return;
  if (e.target.closest('#profilePop') || e.target.closest('#profileBtn') ||
      e.target.closest('#profileBtnMobile')) return;
  openProfilePop(false);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && profileOpen) {
    openProfilePop(false);
    profileBtn.focus({ preventScroll: true });
  }
});

addEventListener('resize', () => { if (profileOpen) placeProfilePop(); });

/* =========================================================
   data (dummies)
   ========================================================= */
const PRODUCTS = [
  { id: 'oud-royal-noir', name: 'Royal Oud Noir', cat: 'Oud', shape: 'flacon', price: 420, was: 520,
    tag: 'Cambodian oud, rose absolute, grey amber', featured: true, seed: '#b99a5d',
    sizes: [50, 100, 200], unit: 'ml', upcharge: { 50: 0, 100: 180, 200: 420 },
    specs: [['Concentration', 'Extrait 30%'], ['Top', 'Bergamot, pink pepper'],
            ['Heart', 'Damascena rose'], ['Base', 'Aged Cambodian oud'], ['Longevity', '14+ hours']] },

  { id: 'oud-cambodi', name: 'Cambodi Intense', cat: 'Oud', shape: 'flacon', price: 560,
    tag: 'Aged twelve years, smoky and resinous', seed: '#8a7548',
    sizes: [50, 100, 200], unit: 'ml', upcharge: { 50: 0, 100: 220, 200: 480 },
    specs: [['Concentration', 'Extrait 35%'], ['Top', 'Saffron, cumin'],
            ['Heart', 'Smoked oud resin'], ['Base', 'Labdanum, castoreum'], ['Longevity', '16+ hours']] },

  { id: 'dehn-al-oud', name: 'Dehn Al Oud Hindi', cat: 'Oud', shape: 'vial', price: 680,
    tag: 'Pure distilled oil, hand-poured', featured: true, seed: '#6f6247',
    sizes: [3, 6, 12], unit: 'ml', upcharge: { 3: 0, 6: 420, 12: 900 },
    specs: [['Type', 'Pure dehn al oud'], ['Origin', 'Assam, India'],
            ['Distilled', '1998'], ['Base', 'Wood, leather, smoke'], ['Longevity', '24+ hours']] },

  { id: 'oud-mubakhar', name: 'Oud Mubakhar', cat: 'Oud', shape: 'jar', price: 340,
    tag: 'Wood chips, labdanum, saffron', seed: '#7d6a4d',
    sizes: [50, 100], unit: 'ml', upcharge: { 50: 0, 100: 210 },
    specs: [['Concentration', 'Extrait 25%'], ['Top', 'Saffron'], ['Heart', 'Oud chips'],
            ['Base', 'Labdanum, amber'], ['Longevity', '12+ hours']] },

  { id: 'amber-nuit', name: 'Amber Nuit', cat: 'Perfume', shape: 'bottle', price: 310,
    tag: 'Amber, tonka, vanilla absolute', featured: true, seed: '#b58c5e',
    sizes: [50, 100, 200], unit: 'ml', upcharge: { 50: 0, 100: 120, 200: 260 },
    specs: [['Concentration', 'Eau de parfum'], ['Top', 'Bitter orange'],
            ['Heart', 'Amber, orris'], ['Base', 'Tonka, vanilla'], ['Longevity', '10 hours']] },

  { id: 'rose-tariq', name: 'Rose Tariq', cat: 'Perfume', shape: 'flacon', price: 290,
    tag: 'Damascena rose, pink pepper, musk', seed: '#a4717a',
    sizes: [50, 100], unit: 'ml', upcharge: { 50: 0, 100: 110 },
    specs: [['Concentration', 'Eau de parfum'], ['Top', 'Pink pepper'],
            ['Heart', 'Damascena rose'], ['Base', 'White musk, cedar'], ['Longevity', '9 hours']] },

  { id: 'musk-blanc', name: 'Musk Blanc', cat: 'Perfume', shape: 'bottle', price: 240,
    tag: 'White musk, iris, soft cedar', seed: '#9aa0a8',
    sizes: [50, 100], unit: 'ml', upcharge: { 50: 0, 100: 90 },
    specs: [['Concentration', 'Eau de parfum'], ['Top', 'Aldehydes'],
            ['Heart', 'Iris, cotton musk'], ['Base', 'Cedar, ambrette'], ['Longevity', '8 hours']] },

  { id: 'noir-absolu', name: 'Noir Absolu', cat: 'Perfume', shape: 'flacon', price: 360,
    tag: 'Leather, black pepper, oud accord', seed: '#7c7b74',
    sizes: [50, 100, 200], unit: 'ml', upcharge: { 50: 0, 100: 130, 200: 300 },
    specs: [['Concentration', 'Extrait 22%'], ['Top', 'Black pepper'],
            ['Heart', 'Suede, oud accord'], ['Base', 'Vetiver, tobacco'], ['Longevity', '12 hours']] },

  { id: 'attar-al-layl', name: 'Attar Al Layl', cat: 'Attar', shape: 'vial', price: 180,
    tag: 'Night jasmine, sandalwood', featured: true, seed: '#8d8398',
    sizes: [3, 6, 12], unit: 'ml', upcharge: { 3: 0, 6: 120, 12: 260 },
    specs: [['Type', 'Alcohol-free attar'], ['Top', 'Neroli'],
            ['Heart', 'Jasmine sambac'], ['Base', 'Sandalwood'], ['Longevity', '10+ hours']] },

  { id: 'attar-saffron', name: 'Attar Saffron', cat: 'Attar', shape: 'vial', price: 160,
    tag: 'Saffron, rose, wild honey', seed: '#b8843c',
    sizes: [3, 6, 12], unit: 'ml', upcharge: { 3: 0, 6: 100, 12: 220 },
    specs: [['Type', 'Alcohol-free attar'], ['Top', 'Saffron threads'],
            ['Heart', 'Rose, honey'], ['Base', 'Benzoin'], ['Longevity', '9+ hours']] },

  { id: 'bakhoor-maqbool', name: 'Bakhoor Maqbool', cat: 'Bakhoor', shape: 'box', price: 95,
    tag: 'Oud, musk, ambergris', seed: '#96775a',
    sizes: [40, 60, 100], unit: 'g', upcharge: { 40: 0, 60: 35, 100: 80 },
    specs: [['Format', 'Charcoal-free chips'], ['Burn time', '45 min'],
            ['Notes', 'Oud, musk, ambergris'], ['Origin', 'Muscat'], ['Weight', '40 g']] },

  { id: 'bakhoor-muattar', name: 'Bakhoor Muattar', cat: 'Bakhoor', shape: 'box', price: 120,
    tag: 'Rose, oud, sandal', featured: true, seed: '#a3817f',
    sizes: [40, 60, 100], unit: 'g', upcharge: { 40: 0, 60: 40, 100: 95 },
    specs: [['Format', 'Rose-dipped chips'], ['Burn time', '50 min'],
            ['Notes', 'Rose, oud, sandal'], ['Origin', 'Muscat'], ['Weight', '60 g']] },

  { id: 'diffuser-sandal', name: 'Sandalwood Diffuser', cat: 'Home', shape: 'diffuser', price: 110,
    tag: 'Sandalwood, vetiver · 200 ml', seed: '#9c8f74',
    specs: [['Format', 'Reed diffuser'], ['Size', '200 ml'], ['Reeds', '8 natural'],
            ['Lasts', '4 months'], ['Notes', 'Sandal, vetiver, cashmere']] },

  { id: 'candle-oud', name: 'Oud Candle', cat: 'Home', shape: 'jar', price: 85,
    tag: 'Oud, cedar, smoked amber', seed: '#8a7c69',
    specs: [['Format', 'Coconut wax'], ['Burn time', '52 hours'],
            ['Wick', 'Cotton, single'], ['Notes', 'Oud, cedar, amber'], ['Weight', '220 g']] },

  { id: 'discovery-set', name: 'Oud Discovery Set', cat: 'Gifts', shape: 'box', price: 150,
    tag: 'Five 2 ml extraits in a magnetic case', featured: true, seed: '#a08b63',
    specs: [['Contains', '5 × 2 ml'], ['Includes', 'Royal, Cambodi, Hindi'],
            ['Case', 'Magnetic, travel'], ['Value', '$210 separately'], ['Gift wrap', 'Included']] },

  { id: 'signature-box', name: 'Signature Gift Box', cat: 'Gifts', shape: 'box', price: 260,
    tag: 'Perfume, bakhoor and a brass burner', seed: '#8f7952',
    specs: [['Contains', '3 items'], ['Burner', 'Small brass'],
            ['Case', 'Lined, reusable'], ['Value', '$310 separately'], ['Gift wrap', 'Included']] },

  { id: 'mabkhara-brass', name: 'Brass Mabkhara', cat: 'Accessories', shape: 'burner', price: 140,
    tag: 'Hand-beaten burner, 12 cm', seed: '#b09258',
    specs: [['Material', 'Hand-beaten brass'], ['Height', '12 cm'],
            ['Lining', 'Heat-safe'], ['Origin', 'Sana’a'], ['Weight', '410 g']] },

  { id: 'oud-tongs', name: 'Oud Tongs & Tray', cat: 'Accessories', shape: 'orb', price: 60,
    tag: 'Brass tongs with an ash tray', seed: '#9a8a6c',
    specs: [['Material', 'Brass'], ['Tongs', '18 cm'], ['Tray', '9 cm'],
            ['Care', 'Wipe dry'], ['Weight', '180 g']] },
];

const CATS = ['All', 'Oud', 'Perfume', 'Attar', 'Bakhoor', 'Home', 'Gifts', 'Accessories'];
const byId = (id) => PRODUCTS.find((p) => p.id === id);

function shapeHTML(p) {
  return `<div class="shape shape--${p.shape}" aria-hidden="true"><span class="shape-body"></span></div>`;
}
const halo = (p, scale = 1) =>
  `<span class="halo" style="background:radial-gradient(circle,${p.seed}66,transparent 68%);transform:scale(${scale})"></span>`;
const sizeLabel = (p) => (p.sizes ? `${p.sizes[0]} ${p.unit}` : '—');
const unitPrice = (p, size) => p.price + (p.upcharge && size != null ? (p.upcharge[size] || 0) : 0);

/* =========================================================
   state
   ========================================================= */
const state = { view: 'discover', cat: 'All', q: '' };
const cart = [];

/* =========================================================
   sidebar — collapse + spring indicator
   ========================================================= */
const appEl = $('#app');
const nav = $('#nav');
const navItems = $$('.nav-item', nav);
const tabs = $$('.tab');
const tabIndEl = $('#tabInd');
const tabIndX = new Spring(0, { response: 0.34, damping: 0.9 });
const tabIndW = new Spring(0, { response: 0.34, damping: 0.9 });
tabIndX.sub((v) => { tabIndEl.style.transform = `translate3d(${v}px,0,0)`; });
tabIndW.sub((v) => { tabIndEl.style.width = `${v}px`; });

function moveTabInd(view, instant) {
  const t = tabs.find((x) => x.dataset.go === view);
  if (!t) return;
  const x = t.offsetLeft, w = t.offsetWidth;
  if (instant || !w) { tabIndX.jump(x); tabIndW.jump(w); }
  else { tabIndX.set(x); tabIndW.set(w); }
}
const navIndicator = $('#navIndicator');
const navY = new Spring(0, { response: 0.34, damping: 0.86 });
const navO = new Spring(0, { response: 0.3, damping: 1 });

navY.sub((v) => { navIndicator.style.transform = `translate3d(0,${v}px,0)`; });
navO.sub((v) => { navIndicator.style.opacity = v; });

const collapseBtn = $('#collapseBtn');
let activeNav = navItems[0];

function setCollapsed(on) {
  appEl.classList.toggle('is-collapsed', on);
  collapseBtn.setAttribute('aria-expanded', String(!on));
  collapseBtn.setAttribute('aria-label', on ? 'Expand sidebar' : 'Collapse sidebar');
  collapseBtn.querySelector('.collapse-label').textContent = on ? 'Expand' : 'Collapse';
  if (profileOpen) {
    placeProfilePop();
    setTimeout(placeProfilePop, 440);
  }
}
collapseBtn.addEventListener('click', () => setCollapsed(!appEl.classList.contains('is-collapsed')));

function paintNav(view) {
  const item = navItems.find((n) => n.dataset.view === view) || navItems[0];
  activeNav = item;
  navItems.forEach((n) => {
    const on = n === item;
    n.classList.toggle('is-active', on);
    if (on) n.setAttribute('aria-current', 'page');
    else n.removeAttribute('aria-current');
  });
  tabs.forEach((t) => t.classList.toggle('is-active', t.dataset.go === view));
  moveTabInd(view);
  navY.set(item.offsetTop - navItems[0].offsetTop);
  navO.set(1);
}

navItems.forEach((item, i) => {
  item.addEventListener('click', (e) => { e.preventDefault(); go(item.dataset.view); });
  item.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = navItems[(i + (e.key === 'ArrowDown' ? 1 : -1) + navItems.length) % navItems.length];
      go(next.dataset.view);
      next.focus();
    }
  });
});

/* =========================================================
   topbar material — scroll-driven
   ========================================================= */
const topbar = $('.topbar');
const glass = new Spring(0, { response: 0.35, damping: 1 });
glass.sub((v) => topbar.style.setProperty('--glass-p', v.toFixed(3)));
addEventListener('scroll', () => {
  glass.set(clamp(scrollY / 46, 0, 1));
}, { passive: true });

/* =========================================================
   render: rail + grid
   ========================================================= */
const railTrack = $('#railTrack');
const railEl = $('#rail');
const gridEl = $('#grid');

const reveals = new Map();
function revealSpring(card) {
  let s = reveals.get(card);
  if (!s) {
    s = new Spring(0, { response: 0.4, damping: 1 });
    s.sub((v) => { card.style.opacity = v; });
    reveals.set(card, s);
  }
  return s;
}

function renderRail() {
  railTrack.innerHTML = PRODUCTS.filter((p) => p.featured).map((p) => `
    <button class="rail-card" data-open="${p.id}" aria-label="${p.name}, ${money.format(p.price)}">
      <div class="stage">${halo(p)}${shapeHTML(p)}</div>
      <h4>${p.name}</h4>
      <p>${p.tag}</p>
      <div class="price">${money.format(p.price)}${p.was ? ` <s>${money.format(p.was)}</s>` : ''}</div>
    </button>`).join('');
}

let cards = [];
function renderCards({ animate = true } = {}) {
  gridEl.innerHTML = PRODUCTS.map((p) => `
    <button class="card" data-open="${p.id}" data-cat="${p.cat}" data-name="${p.name.toLowerCase()}"
            aria-label="${p.name}, ${p.tag}, ${money.format(p.price)}">
      <div class="stage">${halo(p)}${shapeHTML(p)}</div>
      <h4>${p.name}</h4>
      <p class="tag">${p.tag}</p>
      <div class="row">
        <span class="price">${money.format(p.price)}</span>
        <span class="card-unit">${sizeLabel(p)}</span>
      </div>
    </button>`).join('');
  cards = $$('.card', gridEl);
  reveals.clear();
  if (!animate) {
    cards.forEach((card) => { card.style.opacity = 1; });
    return;
  }
  cards.forEach((card, i) => {
    const s = revealSpring(card);
    setTimeout(() => s.set(1), REDUCE ? 0 : 40 + i * 24);
  });
}

renderRail();
renderCards();
paintCurrency();

/* =========================================================
   segmented filter
   ========================================================= */
const segmented = $('#segmented');
const segThumb = $('#segThumb');
segmented.insertAdjacentHTML('beforeend', CATS.map((c) => `
  <button class="seg" role="tab" data-cat="${c}" aria-selected="${c === 'All'}">${c}</button>`).join(''));
const segs = $$('.seg', segmented);

const segX = new Spring(0, { response: 0.32, damping: 0.88 });
const segW = new Spring(0, { response: 0.32, damping: 0.88 });
segX.sub((v) => { segThumb.style.transform = `translate3d(${v}px,0,0)`; });
segW.sub((v) => { segThumb.style.width = `${v}px`; });

function segEl(cat) { return segs.find((s) => s.dataset.cat === cat) || segs[0]; }

function moveThumb(el, instant) {
  if (!el) return;
  const x = el.offsetLeft, w = el.offsetWidth;
  if (instant) { segX.jump(x); segW.jump(w); }
  else { segX.set(x); segW.set(w); }
}

function paintSegs(cat) {
  segs.forEach((s) => s.setAttribute('aria-selected', String(s.dataset.cat === cat)));
}

segs.forEach((s) => s.addEventListener('click', () => setFilter(s.dataset.cat)));

/* =========================================================
   views + filtering
   ========================================================= */
const viewDiscover = $('#viewDiscover');
const collectionSection = $('#collectionSection');
const bagSection = $('#bagSection');
const paySection = $('#paySection');
const collectionTitle = $('#collectionTitle');
const countNote = $('#countNote');
const noResults = $('#noResults');
const topbarTitle = $('#topbarTitle');
const searchEl = $('#search');

function applyFilters() {
  const q = state.q;
  const cat = q ? 'All' : state.cat;
  let shown = 0;
  cards.forEach((card, i) => {
    const match = (cat === 'All' || card.dataset.cat === cat) &&
                  (!q || card.dataset.name.includes(q));
    const wasHidden = card.hidden;
    card.hidden = !match;
    if (match) {
      shown += 1;
      if (wasHidden) {
        const s = revealSpring(card);
        s.jump(0);
        setTimeout(() => s.set(1), REDUCE ? 0 : 5 * i);
      }
    }
  });
  countNote.textContent = `${shown} ${shown === 1 ? 'item' : 'items'}`;
  noResults.hidden = shown > 0;
}

function render() {
  const searching = state.q.length > 0;
  const bagView = state.view === 'bag';
  const payView = state.view === 'pay';
  const showHero = !bagView && !payView && !searching && state.cat === 'All';

  viewDiscover.hidden = !showHero;
  const collectionWasHidden = collectionSection.hidden;
  bagSection.hidden = !bagView;
  collectionSection.hidden = bagView || payView;
  paySection.hidden = !payView;

  const label = payView ? 'Checkout'
    : bagView ? 'Bag'
    : searching ? 'Search'
    : state.cat === 'All' ? 'Discover' : state.cat;
  topbarTitle.textContent = 'Lux Oudh';
  document.title = `Lux Oudh — ${label}`;

  if (payView) { renderPay(); return; }
  if (bagView) { renderBag(); return; }

  collectionTitle.textContent = searching
    ? `Results for “${state.q}”`
    : state.cat === 'All' ? 'The collection' : state.cat;

  moveThumb(segEl(state.cat), collectionWasHidden);
  applyFilters();
}

function go(view) {
  clearSearch();
  if (view === 'Bag') {
    state.view = 'bag';
  } else if (view === 'Discover' || !CATS.includes(view)) {
    state.view = 'discover';
    state.cat = 'All';
  } else {
    state.view = 'category';
    state.cat = view;
  }
  paintSegs(state.cat);
  paintNav(view === 'Bag' ? 'Bag' : state.cat === 'All' ? 'Discover' : state.cat);
  render();
  scrollTo({ top: 0, behavior: REDUCE ? 'auto' : 'smooth' });
}

function setFilter(cat) {
  if (!CATS.includes(cat)) cat = 'All';
  clearSearch();
  state.cat = cat;
  state.view = cat === 'All' ? 'discover' : 'category';
  paintSegs(cat);
  paintNav(cat === 'All' ? 'Discover' : cat);
  render();
}

function clearSearch() {
  state.q = '';
  if (searchEl.value) searchEl.value = '';
  openSearch(false);
}

/* phone: search collapses to an icon and blooms into an overlay field */
const searchWrap = $('#searchWrap');
const searchToggle = $('#searchToggle');
const searchCancel = $('#searchCancel');
const isPhone = () => matchMedia('(max-width: 700px)').matches;

function openSearch(on) {
  searchWrap.classList.toggle('is-open', on);
  topbar.classList.toggle('is-searching', on);
  searchToggle.setAttribute('aria-expanded', String(on));
  if (on) {
    searchEl.focus({ preventScroll: true });
    const end = searchEl.value.length;
    try { searchEl.setSelectionRange(end, end); } catch (e) { /* type=search */ }
  }
}

function closeSearch() {
  openSearch(false);
  clearSearch();
  state.view = state.cat === 'All' ? 'discover' : 'category';
  render();
  searchEl.blur();
}

searchToggle.addEventListener('click', (e) => { e.stopPropagation(); openSearch(true); });
searchCancel.addEventListener('click', (e) => { e.stopPropagation(); closeSearch(); });

searchEl.addEventListener('blur', () => {
  if (!isPhone()) return;
  setTimeout(() => {
    if (!searchWrap.classList.contains('is-open')) return;
    if (searchWrap.contains(document.activeElement)) return;
    if (searchEl.value.trim()) return;
    closeSearch();
  }, 140);
});

searchEl.addEventListener('input', (e) => {
  state.q = e.target.value.trim().toLowerCase();
  if (!state.q) state.view = state.cat === 'All' ? 'discover' : 'category';
  else state.view = 'search';
  render();
});

searchEl.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  e.preventDefault();
  if (searchEl.value) {
    clearSearch();
    state.view = state.cat === 'All' ? 'discover' : 'category';
    render();
  } else if (isPhone()) {
    closeSearch();
  }
});

/* =========================================================
   bag / cart
   ========================================================= */
const bagCountEl = $('#bagCount');
const bagPill = $('#bagPill');
const bagBtn = $('#bagBtn');
const bagList = $('#bagList');
const bagNote = $('#bagNote');
const sumSubtotal = $('#sumSubtotal');
const sumDelivery = $('#sumDelivery');
const sumDiscount = $('#sumDiscount');
const sumTotal = $('#sumTotal');
const sumNote = $('#sumNote');
const checkoutBtn = $('#checkoutBtn');

const bagPress = new Spring(1, { response: 0.28, damping: 0.6 });
bagPress.sub((v) => { bagBtn.style.transform = `scale(${v})`; });

const cartCount = () => cart.reduce((n, i) => n + i.qty, 0);
const cartSubtotal = () => cart.reduce((n, i) => n + i.unit * i.qty, 0);

function syncBag() {
  const n = cartCount();
  bagCountEl.textContent = String(n);
  bagPill.textContent = String(n);
  bagPill.hidden = n === 0;
  const tabCount = $('#tabCount');
  if (tabCount) { tabCount.textContent = String(n); tabCount.hidden = n === 0; }
  bagNote.textContent = n ? `${n} ${n === 1 ? 'item' : 'items'} in your bag` : '';
  if (state.view === 'bag') renderBag();
}

function addToCart(id, size, qty = 1) {
  const p = byId(id);
  if (!p) return;
  const key = `${id}|${size ?? ''}`;
  const unit = unitPrice(p, size);
  const line = cart.find((i) => i.key === key);
  if (line) line.qty += qty;
  else cart.push({ key, id, size, unit, qty });
  syncBag();
  bagPress.set(1.2, {
    response: 0.16, damping: 1,
    done: () => bagPress.set(1, { response: 0.42, damping: 0.62 }),
  });
}

function renderBag() {
  if (!cart.length) {
    bagList.innerHTML = `
      <div class="empty">
        <p style="margin:0 0 1rem">Your bag is empty.</p>
        <button class="btn btn-quiet" data-go="Discover">Browse the collection</button>
      </div>`;
    bagNote.textContent = '';
  } else {
    bagList.innerHTML = cart.map((item) => {
      const p = byId(item.id);
      const sub = p.sizes ? `${item.size} ${p.unit}` : 'One size';
      return `<article class="bag-row">
        <span class="bag-chip" style="background:radial-gradient(circle at 34% 28%,${p.seed},#15150f 82%)"></span>
        <div class="bag-meta">
          <h5>${p.name}</h5>
          <p>${sub} · ${money.format(item.unit)} each</p>
        </div>
        <div class="bag-end">
          <div class="qty">
            <button data-dec="${item.key}" aria-label="Decrease quantity of ${p.name}">−</button>
            <span aria-live="polite">${item.qty}</span>
            <button data-inc="${item.key}" aria-label="Increase quantity of ${p.name}">+</button>
          </div>
          <span class="line-price">${money.format(item.unit * item.qty)}</span>
          <button class="remove" data-remove="${item.key}">Remove</button>
        </div>
      </article>`;
    }).join('');
    bagNote.textContent = `${cartCount()} ${cartCount() === 1 ? 'item' : 'items'} in your bag`;
  }

  const t = computeTotals();
  sumSubtotal.textContent = money.format(t.sub);
  sumDelivery.textContent = cart.length ? (t.delivery === 0 ? 'Free' : money.format(t.delivery)) : '—';
  sumDiscount.textContent = `−${money.format(t.discount)}`;
  sumTotal.textContent = money.format(t.total);
  sumNote.textContent = cart.length === 0
    ? 'Free delivery on orders over $150.'
    : t.sub >= 150 ? 'Free delivery applied — Oudh Circle Gold discount included.'
    : `Add ${money.format(150 - t.sub)} for free delivery.`;
  checkoutBtn.disabled = cart.length === 0;
  checkoutBtn.textContent = cart.length ? 'Checkout' : 'Bag is empty';
}

bagList.addEventListener('click', (e) => {
  const inc = e.target.closest('[data-inc]');
  const dec = e.target.closest('[data-dec]');
  const rem = e.target.closest('[data-remove]');
  if (inc) {
    const line = cart.find((i) => i.key === inc.dataset.inc);
    if (line) { line.qty += 1; syncBag(); }
  } else if (dec) {
    const line = cart.find((i) => i.key === dec.dataset.dec);
    if (line) {
      line.qty -= 1;
      if (line.qty <= 0) cart.splice(cart.indexOf(line), 1);
      syncBag();
    }
  } else if (rem) {
    const i = cart.findIndex((x) => x.key === rem.dataset.remove);
    if (i > -1) { cart.splice(i, 1); syncBag(); }
  }
});

checkoutBtn.addEventListener('click', () => {
  if (!cart.length) return;
  startCheckout();
});

bagBtn.addEventListener('click', () => {
  bagPress.jump(0.9);
  bagPress.set(1, { response: 0.35, damping: 0.6 });
  go('Bag');
});

/* =========================================================
   checkout — fake payment
   ========================================================= */
const payFormWrap = $('#payForm');
const payDoneEl = $('#payDone');
const payFormEl = $('#payFormEl');
const payBtn = $('#payBtn');
const payItemsEl = $('#payItems');
const promoRow = $('#promoRow');
const deliveryNote = $('#deliveryNote');

const pay = { delivery: 'standard', promo: null, promoCode: '', done: false, busy: false, receipt: null };

const digits = (v) => v.replace(/\D/g, '');

function computeTotals() {
  const sub = cartSubtotal();
  const discount = Math.round(sub * 0.1);
  const promoOff = pay.promo ? Math.round(sub * pay.promo) : 0;
  const freeStandard = sub === 0 || sub >= 150;
  const base = freeStandard ? 0 : 12;
  const delivery = sub === 0 ? 0 : (pay.delivery === 'express' ? base + 12 : base);
  return { sub, discount, promoOff, delivery, total: Math.max(0, sub - discount - promoOff + delivery) };
}

function startCheckout() {
  if (!cart.length) return;
  pay.done = false;
  pay.busy = false;
  pay.receipt = null;
  pay.delivery = 'standard';
  pay.promo = null;
  pay.promoCode = '';
  state.view = 'pay';
  paintNav('Bag');
  render();
  scrollTo({ top: 0, behavior: REDUCE ? 'auto' : 'smooth' });
  setTimeout(() => $('#fName').focus({ preventScroll: true }), 80);
}

function renderPay() {
  if (pay.done && pay.receipt) {
    payFormWrap.hidden = true;
    payDoneEl.hidden = false;
    $('#doneId').textContent = `Order ${pay.receipt.id} · ${money.format(pay.receipt.total)}`;
    $('#doneNote').textContent = pay.receipt.delivery === 'express'
      ? 'Express delivery — arriving tomorrow before 6 pm.'
      : 'Standard delivery — arriving in 2–4 days.';
    // restart the tick animation
    const tick = payDoneEl.querySelector('.tick');
    tick.style.animation = 'none';
    void tick.offsetWidth;
    tick.style.animation = '';
    return;
  }

  payFormWrap.hidden = false;
  payDoneEl.hidden = true;

  payItemsEl.innerHTML = cart.length
    ? cart.map((item) => {
        const p = byId(item.id);
        return `<div class="pay-item">
          <span class="swatchdot" style="background:radial-gradient(circle at 34% 28%,${p.seed},#15150f 82%)"></span>
          <span class="nm">${p.name}<span class="qn"> × ${item.qty}</span></span>
          <span class="pr">${money.format(item.unit * item.qty)}</span>
        </div>`;
      }).join('')
    : '<p class="sum-note" style="margin:0">Your bag is empty.</p>';

  const t = computeTotals();
  $('#pSub').textContent = money.format(t.sub);
  $('#pDeliv').textContent = t.sub === 0 ? '—' : (t.delivery === 0 ? 'Free' : money.format(t.delivery));
  $('#pDisc').textContent = `−${money.format(t.discount)}`;
  $('#pPromo').textContent = `−${money.format(t.promoOff)}`;
  promoRow.hidden = !pay.promo;
  $('#pTotal').textContent = money.format(t.total);
  payBtn.querySelector('span').textContent = `Pay ${money.format(t.total)}`;

  $$('[data-delivery]').forEach((b) =>
    b.setAttribute('aria-pressed', String(b.dataset.delivery === pay.delivery)));
  deliveryNote.textContent = pay.delivery === 'express' ? 'Tomorrow · +$12' : '2–4 days · free';

  const promoInput = $('#fPromo');
  if (promoInput && pay.promoCode && document.activeElement !== promoInput) {
    promoInput.value = pay.promoCode;
  }
}

/* live card preview */
function updateMock() {
  const numEl = $('#fNum'), nameEl = $('#fName'), expEl = $('#fExp');
  const d = digits(numEl.value).slice(0, 16);
  const groups = (d.padEnd(16, '•').match(/.{4}/g) || []).join(' ');
  $('#mockNum').textContent = groups;
  $('#mockName').textContent = (nameEl.value.trim() || 'YOUR NAME').toUpperCase().slice(0, 24);
  $('#mockExp').textContent = expEl.value || 'MM/YY';
  const brand = d[0] === '4' ? 'Visa' : d[0] === '5' ? 'Mastercard'
    : d[0] === '3' ? 'Amex' : d[0] === '6' ? 'Discover' : 'Card';
  $('#mockBrand').textContent = brand;
  $('#cardMock').classList.toggle('is-valid', d.length === 16);
}

$('#fNum').addEventListener('input', (e) => {
  const d = digits(e.target.value).slice(0, 16);
  e.target.value = (d.match(/.{1,4}/g) || []).join(' ');
  updateMock();
  revalidate('num');
});
$('#fExp').addEventListener('input', (e) => {
  const d = digits(e.target.value).slice(0, 4);
  e.target.value = d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
  updateMock();
  revalidate('exp');
});
$('#fCvc').addEventListener('input', (e) => {
  e.target.value = digits(e.target.value).slice(0, 4);
  revalidate('cvc');
});
$('#fName').addEventListener('input', () => { updateMock(); revalidate('name'); });
$('#fEmail').addEventListener('input', () => revalidate('email'));

/* validation */
function validExpiry(v) {
  const d = digits(v);
  if (d.length !== 4) return false;
  const mm = Number(d.slice(0, 2)), yy = Number(d.slice(2));
  if (mm < 1 || mm > 12) return false;
  return new Date(2000 + yy, mm, 1) > new Date();
}
const fields = {
  name: { get el() { return $('#fName'); }, test: (v) => v.trim().length >= 2, msg: 'Enter the name on the card.' },
  num: { get el() { return $('#fNum'); }, test: (v) => digits(v).length === 16, msg: 'A card number needs 16 digits.' },
  exp: { get el() { return $('#fExp'); }, test: validExpiry, msg: 'Use MM/YY, and not a past date.' },
  cvc: { get el() { return $('#fCvc'); }, test: (v) => /^\d{3,4}$/.test(v), msg: '3 or 4 digits.' },
  email: { get el() { return $('#fEmail'); }, test: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v), msg: 'Enter a valid email address.' },
};

function markField(key, good, message) {
  const el = fields[key].el;
  const wrap = el.closest('.field');
  wrap.classList.toggle('is-invalid', !good);
  wrap.querySelector('.err').textContent = good ? '' : (message || fields[key].msg);
}

function revalidate(key) {
  const el = fields[key].el;
  if (!el.closest('.field').classList.contains('is-invalid')) return;
  markField(key, fields[key].test(el.value));
}

function validatePayForm() {
  let firstBad = null;
  Object.keys(fields).forEach((key) => {
    const good = fields[key].test(fields[key].el.value);
    markField(key, good);
    if (!good && !firstBad) firstBad = fields[key].el;
  });
  if (firstBad) { firstBad.focus({ preventScroll: true }); return false; }
  return true;
}

/* delivery + promo */
$('#deliveryChips').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-delivery]');
  if (!btn) return;
  pay.delivery = btn.dataset.delivery;
  renderPay();
});

const PROMOS = { OUDH15: 0.15, GOLD10: 0.1 };

$('#promoBtn').addEventListener('click', () => {
  const input = $('#fPromo');
  const code = input.value.trim().toUpperCase();
  const wrap = input.closest('.field');
  if (!code) {
    pay.promo = null; pay.promoCode = '';
    wrap.classList.remove('is-invalid');
    wrap.querySelector('.err').textContent = '';
    renderPay();
    return;
  }
  if (PROMOS[code]) {
    pay.promo = PROMOS[code];
    pay.promoCode = code;
    wrap.classList.remove('is-invalid');
    const err = wrap.querySelector('.err');
    err.textContent = '';
    err.style.opacity = '0';
  } else {
    pay.promo = null;
    pay.promoCode = '';
    wrap.classList.add('is-invalid');
    wrap.querySelector('.err').textContent = 'That code isn\u2019t valid. Try OUDH15.';
    wrap.querySelector('.err').style.opacity = '1';
  }
  renderPay();
});

/* pay */
payFormEl.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (pay.busy || !cart.length) return;
  if (!validatePayForm()) return;

  pay.busy = true;
  payBtn.classList.add('is-busy');
  payBtn.disabled = true;

  const t = computeTotals();
  await new Promise((r) => setTimeout(r, REDUCE ? 450 : 1500));

  pay.receipt = {
    id: `LX-${Math.floor(100000 + Math.random() * 900000)}`,
    total: t.total,
    items: cart.map((i) => ({ ...i })),
    delivery: pay.delivery,
  };
  pay.busy = false;
  pay.done = true;
  payBtn.classList.remove('is-busy');
  payBtn.disabled = false;
  cart.length = 0;
  syncBag();
  renderPay();
  scrollTo({ top: 0, behavior: REDUCE ? 'auto' : 'smooth' });
});

$('#payBack').addEventListener('click', () => go('Bag'));

/* =========================================================
   featured rail — 1:1 drag, rubber band, momentum snap
   ========================================================= */
const rail = {
  x: new Spring(0, { response: 0.45, damping: 0.86 }),
  vel: new Velocity(),
  drag: null,
  moved: false,
};
rail.x.sub((v) => { railTrack.style.transform = `translate3d(${v}px,0,0)`; });

const railBounds = () => {
  const first = railTrack.firstElementChild, last = railTrack.lastElementChild;
  if (!first || !last) return { min: 0, max: 0 };
  const contentW = last.getBoundingClientRect().right - first.getBoundingClientRect().left;
  return { min: Math.min(0, railEl.clientWidth - contentW), max: 0 };
};

const railSnaps = () => {
  const { min, max } = railBounds();
  const base = railTrack.getBoundingClientRect().left;
  const list = [...railTrack.children].map((c) =>
    clamp(-(c.getBoundingClientRect().left - base), min, max));
  if (!list.includes(min)) list.push(min);
  return list.sort((a, b) => a - b);
};

const nearest = (list, v) =>
  list.reduce((best, n) => (Math.abs(n - v) < Math.abs(best - v) ? n : best), list[0]);

railEl.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  rail.drag = { id: e.pointerId, startX: e.clientX, start: rail.x.value, captured: false };
  rail.moved = false;
  rail.vel.clear();
  rail.vel.add(e.clientX, e.timeStamp);
  rail.x.set(rail.x.value, { velocity: 0 });
});

railEl.addEventListener('pointermove', (e) => {
  const d = rail.drag;
  if (!d || e.pointerId !== d.id) return;
  const dx = e.clientX - d.startX;
  if (!d.captured) {
    if (Math.abs(dx) < 5) return;      // hysteresis before the gesture is ours
    d.captured = true;
    railEl.setPointerCapture(e.pointerId);
  }
  rail.moved = true;
  rail.vel.add(e.clientX, e.timeStamp);
  const { min, max } = railBounds();
  let next = d.start + dx;
  if (next > max) next = max + rubberband(next - max, railEl.clientWidth);
  else if (next < min) next = min + rubberband(next - min, railEl.clientWidth);
  rail.x.jump(next);
});

function endRailDrag(e) {
  if (!rail.drag || (e && e.pointerId !== rail.drag.id)) return;
  rail.drag = null;
  const { min, max } = railBounds();
  const v = REDUCE ? 0 : rail.vel.get();
  const projected = clamp(rail.x.value + project(v), min, max);
  const target = nearest(railSnaps(), projected);
  rail.x.set(target, { velocity: v, response: 0.42, damping: 0.85 });
}
railEl.addEventListener('pointerup', endRailDrag);
railEl.addEventListener('pointercancel', endRailDrag);

railTrack.addEventListener('click', (e) => {
  if (rail.moved) { e.preventDefault(); e.stopPropagation(); rail.moved = false; }
}, true);

function nudge(dir) {
  const snaps = railSnaps();
  const cur = nearest(snaps, rail.x.value);
  const i = snaps.indexOf(cur);
  const next = snaps[clamp(i + dir, 0, snaps.length - 1)];
  rail.x.set(next, { response: 0.42, damping: 0.88 });
}
$('#railPrev').addEventListener('click', () => nudge(-1));
$('#railNext').addEventListener('click', () => nudge(1));

/* =========================================================
   sheet — material, push-back, drag to dismiss
   ========================================================= */
const sheetEl = $('#sheet');
const sheetBody = $('#sheetBody');
const sheetGrip = $('#sheetGrip');
const scrimEl = $('#scrim');
const mainEl = $('#main');

const sheetX = new Spring(0, { response: 0.42, damping: 0.88 });
const sheetO = new Spring(0, { response: 0.3, damping: 1 });
const push = new Spring(0, { response: 0.4, damping: 1 });

sheetX.sub((v) => { sheetEl.style.transform = `translate3d(${v}px,0,0)`; });
sheetO.sub((v) => { scrimEl.style.opacity = v; });
push.sub((v) => {
  mainEl.style.transform = v < 0.001 ? '' :
    `translate3d(${-v * 16}px,0,0) scale(${1 - v * 0.012})`;
});

const sheetState = { open: false, lastFocus: null, product: null, size: null, price: null, drag: null };
const sheetWidth = () => sheetEl.offsetWidth + 24;

function setBackgroundInert(on) {
  if (on) appEl.setAttribute('inert', '');
  else appEl.removeAttribute('inert');
}

function openSheet(id, trigger) {
  const p = byId(id);
  if (!p) return;
  sheetState.product = p;
  sheetState.lastFocus = trigger || document.activeElement;
  sheetState.size = p.sizes ? p.sizes[0] : null;
  sheetState.price = p.price;

  sheetBody.innerHTML = `
    <div class="sheet-stage">${halo(p, 1.15)}${shapeHTML(p)}</div>
    <span class="sheet-badge">${p.cat}</span>
    <h2 id="sheetTitle">${p.name}</h2>
    <p class="sub">${p.tag}</p>
    <div class="price-big"><span id="sheetPrice">${money.format(p.price)}</span><em>or
      ${money.format(Math.round(p.price / 6))}/mo for 6 months</em></div>

    ${p.sizes ? `<div class="opt-group">
      <div class="opt-label"><span>Size</span><b id="sizeNote">${p.sizes[0]} ${p.unit}</b></div>
      <div class="chips" id="sizeChips">${p.sizes.map((s) => `
        <button class="chip" data-size="${s}" aria-pressed="${s === p.sizes[0]}">${s} ${p.unit}</button>`).join('')}
      </div></div>` : ''}

    <dl class="specs">${p.specs.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
    <button class="add-btn" id="addBtn">Add to bag · ${money.format(p.price)}</button>`;

  const priceEl = $('#sheetPrice');
  const addBtn = $('#addBtn');
  const ps = new Spring(p.price, { response: 0.36, damping: 1 });
  ps.sub((v) => {
    priceEl.textContent = money.format(Math.round(v));
    addBtn.textContent = `Add to bag · ${money.format(Math.round(v))}`;
  });

  const sizeChips = $('#sizeChips');
  if (sizeChips) {
    sizeChips.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-size]');
      if (!btn) return;
      sheetState.size = Number(btn.dataset.size);
      $$('[data-size]', sizeChips).forEach((b) =>
        b.setAttribute('aria-pressed', String(b === btn)));
      $('#sizeNote').textContent = `${sheetState.size} ${p.unit}`;
      sheetState.price = unitPrice(p, sheetState.size);
      ps.set(sheetState.price);
    });
  }

  addBtn.addEventListener('click', () => {
    addToCart(p.id, sheetState.size, 1);
    closeSheet();
  });

  scrimEl.hidden = false;
  sheetEl.style.visibility = 'visible';
  sheetEl.setAttribute('aria-hidden', 'false');
  setBackgroundInert(true);
  sheetState.open = true;

  sheetX.jump(sheetWidth());
  sheetO.jump(0);
  requestAnimationFrame(() => {
    sheetX.set(0, { response: 0.44, damping: 0.86 });
    sheetO.set(1);
    push.set(1);
  });
  $('#sheetClose').focus({ preventScroll: true });
}

function closeSheet(velocity = 0) {
  if (!sheetState.open) return;
  sheetState.open = false;
  sheetX.set(sheetWidth(), {
    velocity, response: 0.4, damping: 0.92,
    done: () => {
      sheetEl.style.visibility = 'hidden';
      sheetEl.setAttribute('aria-hidden', 'true');
      scrimEl.hidden = true;
      setBackgroundInert(false);
      if (sheetState.lastFocus) sheetState.lastFocus.focus({ preventScroll: true });
    },
  });
  sheetO.set(0, { response: 0.3, damping: 1 });
  push.set(0);
}

const sheetVel = new Velocity();
sheetGrip.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  sheetGrip.setPointerCapture(e.pointerId);
  sheetState.drag = { id: e.pointerId, startX: e.clientX, start: sheetX.value };
  sheetVel.clear();
  sheetVel.add(e.clientX, e.timeStamp);
});

sheetGrip.addEventListener('pointermove', (e) => {
  const d = sheetState.drag;
  if (!d || e.pointerId !== d.id) return;
  sheetVel.add(e.clientX, e.timeStamp);
  let next = d.start + (e.clientX - d.startX);
  if (next < 0) next = rubberband(next, sheetWidth());
  sheetX.jump(next);
});

function endSheetDrag(e) {
  const d = sheetState.drag;
  if (!d || (e && e.pointerId !== d.id)) return;
  sheetState.drag = null;
  const v = REDUCE ? 0 : sheetVel.get();
  const projected = sheetX.value + project(v);
  const shouldClose = sheetX.value > sheetWidth() * 0.32 ||
                      projected > sheetWidth() * 0.5 || v > 700;
  if (shouldClose) closeSheet(v);
  else sheetX.set(0, { velocity: v, response: 0.42, damping: 0.86 });
}
sheetGrip.addEventListener('pointerup', endSheetDrag);
sheetGrip.addEventListener('pointercancel', endSheetDrag);

$('#sheetClose').addEventListener('click', () => closeSheet());
scrimEl.addEventListener('click', () => closeSheet());

/* delegated navigation / sheet triggers */
document.addEventListener('click', (e) => {
  const navgo = e.target.closest('[data-go]');
  if (navgo) { go(navgo.dataset.go); return; }
  const opener = e.target.closest('[data-open]');
  if (opener) openSheet(opener.dataset.open, opener);
});

document.addEventListener('keydown', (e) => {
  if (!sheetState.open) return;
  if (e.key === 'Escape') { e.preventDefault(); closeSheet(); return; }
  if (e.key !== 'Tab') return;
  const f = $$('button, [href], input, [tabindex]:not([tabindex="-1"])', sheetEl)
    .filter((el) => !el.disabled && el.offsetParent !== null);
  if (!f.length) return;
  const first = f[0], last = f[f.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});

/* =========================================================
   offline shell (PWA) — only over http(s), never file://
   ========================================================= */
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => { /* offline shell is optional */ });
  });
}

/* =========================================================
   settle initial layout
   ========================================================= */
requestAnimationFrame(() => {
  navY.jump(0);
  navO.jump(1);
  paintNav('Discover');
  paintSegs('All');
  render();
  moveThumb(segs[0], true);
});
addEventListener('resize', () => {
  moveThumb(segEl(state.cat), true);
  if (activeNav) {
    navY.jump(activeNav.offsetTop - navItems[0].offsetTop);
    moveTabInd(activeNav.dataset.view, true);
  }
  if (profileOpen) placeProfilePop();
});
