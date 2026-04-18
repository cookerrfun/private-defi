/* =========================================================
   COOKER APP — SPA with demo/live backend duality
   ========================================================= */

// ==========================================================
// STATE
// ==========================================================
const App = {
  mode: localStorage.getItem('cooker_mode') || 'demo', // 'demo' | 'live'
  wallet: null,      // shortened address string
  walletFull: null,  // full public key string
  view: 'dashboard',
  vaultFilter: 'all',
  cache: {},
};

// ==========================================================
// BACKEND LAYER — same interface, two implementations
// ==========================================================
const SEED_VAULTS = [
  { id: 'vlt_pepper',   name: 'Pepper Alpha',      sub: 'Market-neutral',      manager: '0x7f…c21a', tvl: 42800000, pnl30: 18.74, sharpe: 2.41, risk: 'Low',    color: '#f97316', positionsEnc: 8, strategy: 'Delta-neutral pairs trading across SOL/USDC perps.' },
  { id: 'vlt_saffron',  name: 'Saffron Basis',     sub: 'Delta-neutral basis', manager: '0xa2…91ff', tvl: 31200000, pnl30: 12.18, sharpe: 3.02, risk: 'Low',    color: '#fbbf24', positionsEnc: 6, strategy: 'Funding-rate harvesting via perp/spot basis on Jupiter Perps.' },
  { id: 'vlt_molten',   name: 'Molten Perp',       sub: 'Directional perp',    manager: '0x3b…4d09', tvl: 19400000, pnl30: 27.10, sharpe: 1.84, risk: 'High',   color: '#fb923c', positionsEnc: 9, strategy: 'Momentum-following on SOL/BTC perps with trailing stops.' },
  { id: 'vlt_cayenne',  name: 'Cayenne LST',       sub: 'LST yield overlay',   manager: '0xcc…ae73', tvl: 14900000, pnl30: 9.42,  sharpe: 4.12, risk: 'Low',    color: '#ef4444', positionsEnc: 5, strategy: 'JitoSOL-mSOL LP with borrow-leveraged yield overlay.' },
  { id: 'vlt_cumin',    name: 'Cumin Systematic',  sub: 'ML systematic',       manager: '0x90…7b22', tvl: 8600000,  pnl30: -2.11, sharpe: 0.76, risk: 'Medium', color: '#a16207', positionsEnc: 7, strategy: 'ML-driven cross-asset rotation on a 4-hour signal window.' },
  { id: 'vlt_tabasco',  name: 'Tabasco Vol',       sub: 'Vol harvesting',      manager: '0x11…0e44', tvl: 6300000,  pnl30: 14.89, sharpe: 2.15, risk: 'Medium', color: '#dc2626', positionsEnc: 6, strategy: 'Short-vol strangles on ETH/SOL options, hedged delta.' },
];

function fakeHash() {
  const c = '0123456789abcdef'; let h = '0x';
  for (let i = 0; i < 40; i++) h += c[Math.floor(Math.random() * 16)];
  return h;
}
function computeShares(amount) {
  const s1 = Math.floor(amount * (0.25 + Math.random() * 0.2));
  const s2 = Math.floor((amount - s1) * (0.4 + Math.random() * 0.3));
  return [s1, s2, amount - s1 - s2];
}

// ---------- DEMO backend (localStorage) ----------
const DEMO_KEY = 'cooker_demo_v1';

function demoLoad() {
  try {
    const raw = localStorage.getItem(DEMO_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  const initial = {
    vaults: JSON.parse(JSON.stringify(SEED_VAULTS)),
    positions: {},
    activity: [],
  };
  localStorage.setItem(DEMO_KEY, JSON.stringify(initial));
  return initial;
}
function demoSave(s) { localStorage.setItem(DEMO_KEY, JSON.stringify(s)); }

const DemoBackend = {
  async vaults() {
    const s = demoLoad();
    return { vaults: s.vaults, totalTvl: s.vaults.reduce((a, v) => a + v.tvl, 0) };
  },
  async vault(id) {
    const s = demoLoad();
    const v = s.vaults.find(v => v.id === id);
    if (!v) throw new Error('Vault not found');
    return { vault: v };
  },
  async portfolio(wallet) {
    const s = demoLoad();
    const pos = s.positions[wallet] || {};
    const enriched = Object.entries(pos).map(([vaultId, p]) => {
      const v = s.vaults.find(v => v.id === vaultId);
      if (!v) return null;
      const currentValue = p.amount * (1 + v.pnl30 / 100);
      return { vaultId, vaultName: v.name, color: v.color, ...p, currentValue, pnlPct: v.pnl30 };
    }).filter(Boolean);
    const totalDeposited = enriched.reduce((a, p) => a + p.amount, 0);
    const totalValue = enriched.reduce((a, p) => a + p.currentValue, 0);
    return {
      wallet, positions: enriched, totalDeposited, totalValue,
      pnl: totalValue - totalDeposited,
      pnlPct: totalDeposited > 0 ? ((totalValue - totalDeposited) / totalDeposited) * 100 : 0,
    };
  },
  async activity(limit = 20) {
    const s = demoLoad();
    return { activity: s.activity.slice(0, limit) };
  },
  async deposit(wallet, vaultId, amount) {
    const s = demoLoad();
    const v = s.vaults.find(v => v.id === vaultId);
    if (!v) throw new Error('Vault not found');
    s.positions[wallet] = s.positions[wallet] || {};
    const existing = s.positions[wallet][vaultId];
    s.positions[wallet][vaultId] = {
      amount: (existing?.amount || 0) + amount,
      depositedAt: existing?.depositedAt || Date.now(),
      receiptTokens: (existing?.receiptTokens || 0) + amount,
    };
    v.tvl += amount;
    const shares = computeShares(amount);
    const attestation = fakeHash();
    const ev = { id: `evt_${Date.now()}`, type: 'deposit', ts: Date.now(), wallet: wallet.slice(0,6)+'…'+wallet.slice(-4), vaultId, vaultName: v.name, amount, shares, attestation };
    s.activity.unshift(ev);
    if (s.activity.length > 100) s.activity.length = 100;
    demoSave(s);
    return { success: true, position: s.positions[wallet][vaultId], shares, attestation, event: ev };
  },
  async withdraw(wallet, vaultId, amount) {
    const s = demoLoad();
    const v = s.vaults.find(v => v.id === vaultId);
    const p = s.positions[wallet]?.[vaultId];
    if (!v) throw new Error('Vault not found');
    if (!p || p.amount < amount) throw new Error('Insufficient position');
    p.amount -= amount;
    p.receiptTokens -= amount;
    v.tvl -= amount;
    if (p.amount <= 0) delete s.positions[wallet][vaultId];
    const attestation = fakeHash();
    const ev = { id: `evt_${Date.now()}`, type: 'withdraw', ts: Date.now(), wallet: wallet.slice(0,6)+'…'+wallet.slice(-4), vaultId, vaultName: v.name, amount, attestation };
    s.activity.unshift(ev);
    if (s.activity.length > 100) s.activity.length = 100;
    demoSave(s);
    return { success: true, attestation, event: ev };
  },
  async createVault(data) {
    const s = demoLoad();
    const v = {
      id: `vlt_${Date.now().toString(36)}`,
      name: data.name, sub: data.sub || 'Custom strategy',
      manager: data.manager.slice(0,6)+'…'+data.manager.slice(-4),
      tvl: 0, pnl30: 0, sharpe: 0,
      risk: data.risk || 'Medium',
      color: data.color || '#f97316',
      positionsEnc: Math.floor(4 + Math.random() * 6),
      strategy: data.strategy,
      createdAt: Date.now(), custom: true,
    };
    s.vaults.unshift(v);
    const attestation = fakeHash();
    const ev = { id: `evt_${Date.now()}`, type: 'vaultCreated', ts: Date.now(), vaultId: v.id, vaultName: v.name, manager: v.manager, attestation };
    s.activity.unshift(ev);
    demoSave(s);
    return { success: true, vault: v, attestation, event: ev };
  },
  async resetDemo() {
    localStorage.removeItem(DEMO_KEY);
    return { success: true };
  }
};

// ---------- LIVE backend (Vercel serverless) ----------
const LiveBackend = {
  async _get(action, params = {}) {
    const qs = new URLSearchParams({ action, ...params });
    const r = await fetch(`/api?${qs}`);
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || 'Request failed');
    return d;
  },
  async _post(action, body) {
    const r = await fetch(`/api?action=${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || 'Request failed');
    return d;
  },
  vaults()                     { return this._get('vaults'); },
  vault(id)                    { return this._get('vault', { id }); },
  portfolio(wallet)            { return this._get('portfolio', { wallet }); },
  activity(limit = 20)         { return this._get('activity', { limit }); },
  deposit(wallet, vaultId, amount)  { return this._post('deposit', { wallet, vaultId, amount }); },
  withdraw(wallet, vaultId, amount) { return this._post('withdraw', { wallet, vaultId, amount }); },
  createVault(data)            { return this._post('createVault', data); },
  resetDemo() { throw new Error('Reset only available in demo mode'); },
};

function backend() { return App.mode === 'demo' ? DemoBackend : LiveBackend; }

// ==========================================================
// UTILITIES
// ==========================================================
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

function fmtUSD(n) {
  if (n == null) return '—';
  if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M';
  if (Math.abs(n) >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
  return '$' + n.toFixed(2);
}
function fmtPct(n, withSign = true) {
  if (n == null) return '—';
  const s = (withSign && n > 0 ? '+' : '') + n.toFixed(2) + '%';
  return s;
}
function fmtRelative(ts) {
  const diff = Date.now() - ts;
  if (diff < 60000) return 'just now';
  if (diff < 3600000) return Math.floor(diff / 60000) + 'm ago';
  if (diff < 86400000) return Math.floor(diff / 3600000) + 'h ago';
  return Math.floor(diff / 86400000) + 'd ago';
}
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

// ==========================================================
// TOAST
// ==========================================================
const toastEl = $('#toast');
let toastTimer;
function toast(msg, isError = false) {
  toastEl.textContent = msg;
  toastEl.classList.toggle('error', isError);
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 3600);
}

// ==========================================================
// WALLET CONNECT
// ==========================================================
function getProvider() {
  if (typeof window === 'undefined') return null;
  if (window.phantom?.solana?.isPhantom) return { p: window.phantom.solana, n: 'Phantom' };
  if (window.solana?.isPhantom)          return { p: window.solana, n: 'Phantom' };
  if (window.solflare?.isSolflare)       return { p: window.solflare, n: 'Solflare' };
  if (window.backpack?.isBackpack)       return { p: window.backpack, n: 'Backpack' };
  if (window.solana)                     return { p: window.solana, n: 'Solana wallet' };
  return null;
}
function shortAddr(pk) { const s = pk.toString(); return s.slice(0, 4) + '…' + s.slice(-4); }

async function connectWallet() {
  // Demo mode: fake wallet so user can try it without a real wallet
  if (App.mode === 'demo' && !getProvider()) {
    const fake = 'Demo' + Math.random().toString(36).slice(2, 10) + 'Wallet' + Math.random().toString(36).slice(2, 6);
    App.wallet = shortAddr(fake);
    App.walletFull = fake;
    updateConnectUI();
    toast('Demo wallet generated · ' + App.wallet);
    refreshCurrentView();
    return;
  }
  const f = getProvider();
  if (!f) {
    toast('No Solana wallet detected. Opening Phantom…', true);
    setTimeout(() => window.open('https://phantom.app/', '_blank'), 900);
    return;
  }
  try {
    const resp = await f.p.connect();
    const pk = resp?.publicKey || f.p.publicKey;
    if (!pk) throw new Error('No public key');
    App.walletFull = pk.toString();
    App.wallet = shortAddr(pk);
    updateConnectUI();
    toast('Connected · ' + App.wallet);
    refreshCurrentView();
    f.p.on?.('disconnect', () => disconnectWallet(true));
  } catch (err) {
    toast(err?.message || 'Connection failed', true);
  }
}

async function disconnectWallet(silent = false) {
  const f = getProvider();
  try { if (f?.p?.disconnect) await f.p.disconnect(); } catch {}
  App.wallet = null;
  App.walletFull = null;
  updateConnectUI();
  if (!silent) toast('Wallet disconnected');
  refreshCurrentView();
}

function updateConnectUI() {
  const btn = $('#connect-btn');
  const label = $('#connect-label');
  if (App.wallet) {
    btn.classList.add('connected');
    label.textContent = App.wallet;
  } else {
    btn.classList.remove('connected');
    label.textContent = 'Connect wallet';
  }
}

$('#connect-btn').addEventListener('click', () => {
  if (App.wallet) disconnectWallet(); else connectWallet();
});

// Eager reconnect
window.addEventListener('load', async () => {
  const f = getProvider();
  if (!f) return;
  try {
    const resp = await f.p.connect?.({ onlyIfTrusted: true });
    const pk = resp?.publicKey || f.p.publicKey;
    if (pk) {
      App.walletFull = pk.toString();
      App.wallet = shortAddr(pk);
      updateConnectUI();
      refreshCurrentView();
    }
  } catch {}
});

// ==========================================================
// MODE TOGGLE
// ==========================================================
$$('.mode-switch__btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const mode = btn.dataset.mode;
    if (mode === App.mode) return;
    App.mode = mode;
    localStorage.setItem('cooker_mode', mode);
    $$('.mode-switch__btn').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
    updateModeUI();
    refreshCurrentView();
    toast(`Switched to ${mode === 'demo' ? 'Demo' : 'Live'} mode`);
  });
});

function updateModeUI() {
  const hint = $('#mode-hint');
  const pill = $('#mode-pill');
  const pillLabel = $('#mode-pill-label');
  if (App.mode === 'demo') {
    hint.textContent = 'Browser-local storage. Resets on clear data.';
    pill.classList.remove('live');
    pillLabel.textContent = 'Demo';
  } else {
    hint.textContent = 'Hits /api serverless functions. Shared state.';
    pill.classList.add('live');
    pillLabel.textContent = 'Live';
  }
}

// ==========================================================
// NAV & ROUTING
// ==========================================================
$$('.side__link').forEach(link => {
  link.addEventListener('click', () => {
    const view = link.dataset.view;
    switchView(view);
    $('#sidebar').classList.remove('open');
  });
});

$('#burger').addEventListener('click', () => {
  $('#sidebar').classList.toggle('open');
});

function switchView(view, extra = {}) {
  App.view = view;
  App.viewExtra = extra;
  $$('.side__link').forEach(l => l.classList.toggle('active', l.dataset.view === view));
  const titles = {
    dashboard: 'Dashboard', vaults: 'Vaults', portfolio: 'Portfolio',
    studio: 'Manager Studio', activity: 'MPC Activity', vaultDetail: extra.vault?.name || 'Vault'
  };
  $('#topbar-title').textContent = titles[view] || 'Cooker';
  renderView();
}

function refreshCurrentView() { renderView(); }

// ==========================================================
// MPC SIMULATION MODAL
// ==========================================================
async function runMpcAnimation(title, sub, steps) {
  const modal = $('#mpc-modal');
  const log = $('#mpc-log');
  const closeBtn = $('#mpc-close');
  $('#mpc-title').textContent = title;
  $('#mpc-sub').textContent = sub;
  log.innerHTML = '';
  closeBtn.style.display = 'none';
  modal.classList.add('show');

  for (const step of steps) {
    await new Promise(r => setTimeout(r, step.delay || 500));
    const line = document.createElement('div');
    line.className = 'mpc-log__line ' + (step.cls || '');
    line.textContent = step.text;
    log.appendChild(line);
    log.scrollTop = log.scrollHeight;
  }
  closeBtn.style.display = 'inline-flex';
}
$('#mpc-close').addEventListener('click', () => $('#mpc-modal').classList.remove('show'));

// ==========================================================
// ACTION MODAL (deposit / withdraw / etc)
// ==========================================================
function openActionModal(html) {
  $('#action-panel').innerHTML = html;
  $('#action-modal').classList.add('show');
}
function closeActionModal() { $('#action-modal').classList.remove('show'); }
$('#action-modal .modal__backdrop').addEventListener('click', closeActionModal);

// ==========================================================
// VIEW RENDERERS
// ==========================================================
const view = $('#view');

async function renderView() {
  view.innerHTML = '<div style="padding:40px;text-align:center;color:var(--muted)">Loading…</div>';
  try {
    if (App.view === 'dashboard') await renderDashboard();
    else if (App.view === 'vaults') await renderVaults();
    else if (App.view === 'portfolio') await renderPortfolio();
    else if (App.view === 'studio') await renderStudio();
    else if (App.view === 'activity') await renderActivity();
    else if (App.view === 'vaultDetail') await renderVaultDetail(App.viewExtra.vault);
  } catch (err) {
    view.innerHTML = `<div class="card">Error: ${escapeHtml(err.message)}</div>`;
  }
}

// ------ Dashboard ------
async function renderDashboard() {
  const { vaults, totalTvl } = await backend().vaults();
  const { activity } = await backend().activity(8);
  const portfolio = App.walletFull ? await backend().portfolio(App.walletFull) : null;

  view.innerHTML = `
    <div class="grid-stats">
      <div class="stat-card">
        <div class="stat-card__label">Encrypted TVL</div>
        <div class="stat-card__val">${fmtUSD(totalTvl)}</div>
        <div class="stat-card__delta pos">Across ${vaults.length} vaults</div>
      </div>
      <div class="stat-card">
        <div class="stat-card__label">Your Deposits</div>
        <div class="stat-card__val">${portfolio ? fmtUSD(portfolio.totalDeposited) : '—'}</div>
        <div class="stat-card__delta">${portfolio ? `${portfolio.positions.length} position(s)` : 'Connect wallet'}</div>
      </div>
      <div class="stat-card">
        <div class="stat-card__label">Portfolio Value</div>
        <div class="stat-card__val">${portfolio ? fmtUSD(portfolio.totalValue) : '—'}</div>
        <div class="stat-card__delta ${portfolio && portfolio.pnl >= 0 ? 'pos' : 'neg'}">${portfolio ? fmtPct(portfolio.pnlPct) : '—'}</div>
      </div>
      <div class="stat-card">
        <div class="stat-card__label">MPC Events</div>
        <div class="stat-card__val">${activity.length}</div>
        <div class="stat-card__delta">${App.mode === 'demo' ? 'Local log' : 'Shared log'}</div>
      </div>
    </div>

    <div class="grid-2col">
      <div class="card">
        <div class="card__head">
          <div>
            <div class="card__title">Top Performing Vaults</div>
            <div class="card__sub">Sealed positions, verified returns</div>
          </div>
          <button class="filter-btn active" onclick="switchView('vaults')">View all →</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:10px">
          ${vaults.slice(0, 4).sort((a,b) => b.pnl30 - a.pnl30).map(v => `
            <div class="act-item" style="cursor:pointer" onclick='openVaultDetail("${v.id}")'>
              <span class="v-card__hex" style="background:${v.color};width:28px;height:28px"></span>
              <div class="act-item__main">
                <div class="act-item__title">${escapeHtml(v.name)}</div>
                <div class="act-item__meta">${escapeHtml(v.sub)} · ${fmtUSD(v.tvl)} TVL</div>
              </div>
              <div class="act-item__time ${v.pnl30 >= 0 ? 'pos' : 'neg'}" style="font-weight:700;color:${v.pnl30 >= 0 ? 'var(--pos)' : 'var(--neg)'}">${fmtPct(v.pnl30)}</div>
            </div>
          `).join('')}
        </div>
      </div>

      <div class="card">
        <div class="card__head">
          <div>
            <div class="card__title">MPC Activity</div>
            <div class="card__sub">Recent computations</div>
          </div>
        </div>
        <div class="activity-list">
          ${activity.length === 0 ? `
            <div style="text-align:center;padding:30px 0;color:var(--muted);font-size:13px">No activity yet.<br/>Deposit into a vault to see MPC events.</div>
          ` : activity.slice(0, 5).map(a => actItem(a)).join('')}
        </div>
      </div>
    </div>
  `;
}

function actItem(a) {
  const icons = {
    deposit: '<svg viewBox="0 0 24 24" fill="none"><path d="M12 4v12m0 0l-5-5m5 5l5-5M4 20h16" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    withdraw: '<svg viewBox="0 0 24 24" fill="none"><path d="M12 20V8m0 0l-5 5m5-5l5 5M4 4h16" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    vaultCreated: '<svg viewBox="0 0 24 24" fill="none"><path d="M12 2l2.39 4.84L20 8l-4 3.9L17 18l-5-2.6L7 18l1-6.1L4 8l5.61-1.16L12 2z" stroke="currentColor" stroke-width="1.6"/></svg>',
  };
  const labels = {
    deposit: 'Deposit · encrypted',
    withdraw: 'Withdrawal · settled',
    vaultCreated: 'Vault created',
  };
  const cls = a.type === 'withdraw' ? 'withdraw' : a.type === 'vaultCreated' ? 'created' : '';
  const detail = a.amount ? `${fmtUSD(a.amount)} → ${escapeHtml(a.vaultName)}` : escapeHtml(a.vaultName || '');
  return `
    <div class="act-item">
      <div class="act-item__ico ${cls}">${icons[a.type] || icons.deposit}</div>
      <div class="act-item__main">
        <div class="act-item__title">${labels[a.type] || a.type}</div>
        <div class="act-item__meta">${detail} · ${escapeHtml((a.attestation || '').slice(0, 14))}…</div>
      </div>
      <div class="act-item__time">${fmtRelative(a.ts)}</div>
    </div>
  `;
}

// ------ Vaults list ------
async function renderVaults() {
  const { vaults } = await backend().vaults();
  const filters = ['all', 'Low', 'Medium', 'High'];
  const filtered = App.vaultFilter === 'all' ? vaults : vaults.filter(v => v.risk === App.vaultFilter);

  view.innerHTML = `
    <div class="filter-row">
      ${filters.map(f => `<button class="filter-btn ${App.vaultFilter === f ? 'active' : ''}" data-filter="${f}">${f === 'all' ? 'All' : f + ' risk'}</button>`).join('')}
    </div>
    <div class="vault-grid">
      ${filtered.map(v => vaultCardHtml(v)).join('')}
    </div>
    ${filtered.length === 0 ? `<div style="padding:40px;text-align:center;color:var(--muted)">No vaults match this filter.</div>` : ''}
  `;

  $$('.filter-btn').forEach(b => b.addEventListener('click', () => {
    App.vaultFilter = b.dataset.filter;
    renderVaults();
  }));
  $$('.v-card').forEach(c => c.addEventListener('click', () => openVaultDetail(c.dataset.id)));
}

function vaultCardHtml(v) {
  return `
    <div class="v-card" data-id="${v.id}">
      <div class="v-card__head">
        <div style="display:flex;align-items:center;gap:12px">
          <span class="v-card__hex" style="background:${v.color}"></span>
          <div>
            <div class="v-card__name">${escapeHtml(v.name)}</div>
            <div class="v-card__sub">${escapeHtml(v.sub)}</div>
          </div>
        </div>
        <span class="v-card__badge risk-${v.risk}">${v.risk}</span>
      </div>
      <div class="v-card__body">
        <div class="v-card__kv"><div class="k">TVL</div><div class="v">${fmtUSD(v.tvl)}</div></div>
        <div class="v-card__kv"><div class="k">30D PnL</div><div class="v ${v.pnl30 >= 0 ? 'pos' : 'neg'}" style="color:${v.pnl30 >= 0 ? 'var(--pos)' : 'var(--neg)'}">${fmtPct(v.pnl30)}</div></div>
        <div class="v-card__kv"><div class="k">Sharpe</div><div class="v">${v.sharpe.toFixed(2)}</div></div>
        <div class="v-card__kv"><div class="k">Manager</div><div class="v">${escapeHtml(v.manager)}</div></div>
      </div>
      <div class="v-card__enc">
        <span>Positions</span>
        <span class="v-card__enc-dots">${'●'.repeat(v.positionsEnc)}</span>
      </div>
    </div>
  `;
}

window.openVaultDetail = async function(vaultId) {
  const { vault } = await backend().vault(vaultId);
  switchView('vaultDetail', { vault });
};

// ------ Vault detail ------
async function renderVaultDetail(vault) {
  const { vault: fresh } = await backend().vault(vault.id);
  const userPosition = App.walletFull ? (await backend().portfolio(App.walletFull)).positions.find(p => p.vaultId === fresh.id) : null;
  const v = fresh;

  view.innerHTML = `
    <div style="display:flex;align-items:center;gap:12px;margin-bottom:24px">
      <button class="filter-btn" onclick="switchView('vaults')">← Back to vaults</button>
    </div>

    <div class="grid-2col">
      <div>
        <div class="card">
          <div style="display:flex;align-items:center;gap:16px;margin-bottom:20px">
            <span class="v-card__hex" style="background:${v.color};width:54px;height:54px"></span>
            <div>
              <div style="font-family:var(--font-display);font-weight:700;font-size:26px;letter-spacing:-0.02em">${escapeHtml(v.name)}</div>
              <div style="font-size:13px;color:var(--muted);margin-top:4px">${escapeHtml(v.sub)} · Managed by <span class="mono">${escapeHtml(v.manager)}</span></div>
            </div>
            <span class="v-card__badge risk-${v.risk}" style="margin-left:auto">${v.risk}</span>
          </div>

          <div class="v-detail-strategy">
            <strong>STRATEGY</strong><br/>
            ${escapeHtml(v.strategy)}
          </div>

          <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:14px">
            <div class="stat-card" style="padding:14px"><div class="stat-card__label">TVL</div><div class="stat-card__val" style="font-size:20px">${fmtUSD(v.tvl)}</div></div>
            <div class="stat-card" style="padding:14px"><div class="stat-card__label">30D PnL</div><div class="stat-card__val ${v.pnl30 >= 0 ? 'pos' : 'neg'}" style="font-size:20px;color:${v.pnl30 >= 0 ? 'var(--pos)' : 'var(--neg)'}">${fmtPct(v.pnl30)}</div></div>
            <div class="stat-card" style="padding:14px"><div class="stat-card__label">Sharpe</div><div class="stat-card__val" style="font-size:20px">${v.sharpe.toFixed(2)}</div></div>
            <div class="stat-card" style="padding:14px"><div class="stat-card__label">Positions</div><div class="stat-card__val" style="font-size:20px;color:var(--orange);letter-spacing:3px">${'●'.repeat(Math.min(v.positionsEnc, 6))}</div></div>
          </div>
        </div>

        <div class="card" style="margin-top:20px">
          <div class="card__title" style="margin-bottom:14px">Encrypted position breakdown</div>
          <div class="section-sub" style="margin-bottom:14px">These positions are sealed via MPC. Only the manager can read them.</div>
          ${Array.from({length: Math.min(v.positionsEnc, 6)}).map((_, i) => `
            <div class="pos-row" style="grid-template-columns:1fr auto">
              <div><div style="font-family:var(--font-mono);font-size:13px;color:var(--orange);letter-spacing:3px">●●●●●●●●●●${i % 2 === 0 ? '●●' : ''}</div><div style="font-size:11px;color:var(--muted);margin-top:2px;font-family:var(--font-mono)">slot #${i + 1}</div></div>
              <div style="font-family:var(--font-mono);font-size:12px;color:var(--muted)">sealed</div>
            </div>
          `).join('')}
        </div>
      </div>

      <div>
        <div class="card card--accent">
          <div class="card__title" style="margin-bottom:16px">${userPosition ? 'Manage position' : 'Deposit'}</div>

          ${userPosition ? `
            <div style="padding:12px;background:rgba(34,197,94,0.08);border:1px solid rgba(34,197,94,0.2);border-radius:10px;margin-bottom:16px">
              <div style="font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:0.08em;margin-bottom:4px">Your position</div>
              <div style="font-family:var(--font-mono);font-weight:700;font-size:20px">${fmtUSD(userPosition.amount)}</div>
              <div style="font-size:12px;color:var(--pos);margin-top:2px">Current value: ${fmtUSD(userPosition.currentValue)}</div>
            </div>
          ` : ''}

          <div class="tab-switch">
            <button class="active" data-tab="deposit">Deposit</button>
            <button data-tab="withdraw">Withdraw</button>
          </div>

          <div id="tab-content"></div>
        </div>
      </div>
    </div>
  `;

  const renderTab = (tab) => {
    $$('.tab-switch button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    const tabEl = $('#tab-content');
    if (tab === 'deposit') {
      tabEl.innerHTML = `
        <div class="form-grid">
          <div class="form-field">
            <label>Amount (USDC)</label>
            <input type="number" id="dep-amt" placeholder="0.00" min="0" step="10"/>
            <div class="amount-quick" style="margin-top:10px">
              <button data-amt="100">$100</button>
              <button data-amt="500">$500</button>
              <button data-amt="1000">$1,000</button>
              <button data-amt="10000">$10,000</button>
            </div>
          </div>
          <button class="btn btn--primary btn--lg" id="do-deposit">Deposit into vault</button>
          <div style="font-size:12px;color:var(--muted);line-height:1.5">
            Your deposit is split into secret shares and sent to Arcium's MPC network. Only your receipt token ownership is public.
          </div>
        </div>
      `;
      $$('.amount-quick button').forEach(b => b.addEventListener('click', () => { $('#dep-amt').value = b.dataset.amt; }));
      $('#do-deposit').addEventListener('click', () => handleDeposit(v));
    } else {
      tabEl.innerHTML = `
        <div class="form-grid">
          <div class="form-field">
            <label>Amount (USDC)</label>
            <input type="number" id="wd-amt" placeholder="0.00" min="0" step="10" max="${userPosition?.amount || 0}"/>
            ${userPosition ? `
              <div class="amount-quick" style="margin-top:10px">
                <button data-amt="${userPosition.amount * 0.25}">25%</button>
                <button data-amt="${userPosition.amount * 0.5}">50%</button>
                <button data-amt="${userPosition.amount * 0.75}">75%</button>
                <button data-amt="${userPosition.amount}">Max</button>
              </div>
            ` : ''}
          </div>
          <button class="btn btn--primary btn--lg" id="do-withdraw" ${!userPosition ? 'disabled style="opacity:0.4"' : ''}>Withdraw</button>
          ${!userPosition ? '<div style="font-size:12px;color:var(--muted)">No position to withdraw. Deposit first.</div>' : ''}
        </div>
      `;
      if (userPosition) {
        $$('.amount-quick button').forEach(b => b.addEventListener('click', () => { $('#wd-amt').value = parseFloat(b.dataset.amt).toFixed(2); }));
        $('#do-withdraw').addEventListener('click', () => handleWithdraw(v));
      }
    }
  };

  $$('.tab-switch button').forEach(b => b.addEventListener('click', () => renderTab(b.dataset.tab)));
  renderTab('deposit');
}

async function handleDeposit(vault) {
  if (!App.walletFull) { toast('Connect a wallet first', true); return; }
  const amount = parseFloat($('#dep-amt').value);
  if (!amount || amount <= 0) { toast('Enter a valid amount', true); return; }

  await runMpcAnimation(
    'Encrypting deposit',
    `Splitting ${fmtUSD(amount)} into secret shares for ${vault.name}`,
    [
      { delay: 400, text: '> initializing MPC handshake…', cls: 'label' },
      { delay: 600, text: '> splitting amount into 3-of-3 secret shares', cls: '' },
      { delay: 600, text: `  share #1 → node-alpha.arcium.xyz`, cls: '' },
      { delay: 300, text: `  share #2 → node-beta.arcium.xyz`, cls: '' },
      { delay: 300, text: `  share #3 → node-gamma.arcium.xyz`, cls: '' },
      { delay: 700, text: '> generating zero-knowledge attestation…', cls: 'label' },
      { delay: 900, text: '> submitting to Solana for settlement', cls: '' },
    ]
  );

  try {
    const res = await backend().deposit(App.walletFull, vault.id, amount);
    const log = $('#mpc-log');
    const line1 = document.createElement('div');
    line1.className = 'mpc-log__line success';
    line1.textContent = `✓ deposit settled · ${fmtUSD(amount)} in ${vault.name}`;
    log.appendChild(line1);
    const line2 = document.createElement('div');
    line2.className = 'mpc-log__line hash';
    line2.textContent = `attestation: ${res.attestation}`;
    log.appendChild(line2);
    log.scrollTop = log.scrollHeight;
    toast(`Deposited ${fmtUSD(amount)} → ${vault.name}`);
    // Auto refresh after close
    setTimeout(() => {
      $('#mpc-modal').classList.remove('show');
      renderView();
    }, 1800);
  } catch (err) {
    toast(err.message, true);
    $('#mpc-modal').classList.remove('show');
  }
}

async function handleWithdraw(vault) {
  if (!App.walletFull) { toast('Connect a wallet first', true); return; }
  const amount = parseFloat($('#wd-amt').value);
  if (!amount || amount <= 0) { toast('Enter a valid amount', true); return; }

  await runMpcAnimation(
    'Processing withdrawal',
    `Decrypting ${fmtUSD(amount)} from ${vault.name}`,
    [
      { delay: 400, text: '> requesting MPC computation…', cls: 'label' },
      { delay: 600, text: '> verifying your receipt token ownership', cls: '' },
      { delay: 600, text: '> computing share-of-TVL across nodes', cls: '' },
      { delay: 700, text: '> signing NAV attestation', cls: 'label' },
      { delay: 700, text: '> submitting settlement to Solana', cls: '' },
    ]
  );

  try {
    const res = await backend().withdraw(App.walletFull, vault.id, amount);
    const log = $('#mpc-log');
    const line1 = document.createElement('div');
    line1.className = 'mpc-log__line success';
    line1.textContent = `✓ withdrawal settled · ${fmtUSD(amount)}`;
    log.appendChild(line1);
    const line2 = document.createElement('div');
    line2.className = 'mpc-log__line hash';
    line2.textContent = `attestation: ${res.attestation}`;
    log.appendChild(line2);
    toast(`Withdrew ${fmtUSD(amount)}`);
    setTimeout(() => {
      $('#mpc-modal').classList.remove('show');
      renderView();
    }, 1800);
  } catch (err) {
    toast(err.message, true);
    $('#mpc-modal').classList.remove('show');
  }
}

// ------ Portfolio ------
async function renderPortfolio() {
  if (!App.walletFull) {
    view.innerHTML = `
      <div class="empty-state">
        <div class="empty-state__icon">
          <svg viewBox="0 0 24 24" fill="none" width="36" height="36"><path d="M3 7a2 2 0 012-2h12a2 2 0 012 2v1h1a2 2 0 012 2v7a2 2 0 01-2 2H5a2 2 0 01-2-2V7zm14 2H5v7h14v-7zm-2 2.5a1 1 0 100 2 1 1 0 000-2z" fill="currentColor"/></svg>
        </div>
        <h3>Connect your wallet</h3>
        <p>Sign in with a Solana wallet to see your positions.</p>
        <button class="btn btn--primary" onclick="document.getElementById('connect-btn').click()">Connect wallet</button>
      </div>
    `;
    return;
  }
  const p = await backend().portfolio(App.walletFull);
  view.innerHTML = `
    <div class="grid-stats">
      <div class="stat-card"><div class="stat-card__label">Total Deposited</div><div class="stat-card__val">${fmtUSD(p.totalDeposited)}</div></div>
      <div class="stat-card"><div class="stat-card__label">Current Value</div><div class="stat-card__val">${fmtUSD(p.totalValue)}</div></div>
      <div class="stat-card"><div class="stat-card__label">PnL</div><div class="stat-card__val ${p.pnl >= 0 ? 'pos' : 'neg'}" style="color:${p.pnl >= 0 ? 'var(--pos)' : 'var(--neg)'}">${p.pnl >= 0 ? '+' : ''}${fmtUSD(p.pnl)}</div><div class="stat-card__delta ${p.pnl >= 0 ? 'pos' : 'neg'}">${fmtPct(p.pnlPct)}</div></div>
      <div class="stat-card"><div class="stat-card__label">Active Positions</div><div class="stat-card__val">${p.positions.length}</div></div>
    </div>

    <div class="card">
      <div class="card__head">
        <div>
          <div class="card__title">Your positions</div>
          <div class="card__sub">${App.mode === 'demo' ? 'Stored in your browser' : 'On-chain via MPC'}</div>
        </div>
      </div>
      ${p.positions.length === 0 ? `
        <div class="empty-state">
          <h3>No positions yet</h3>
          <p>Deposit into a vault to get started.</p>
          <button class="btn btn--primary" onclick="switchView('vaults')">Browse vaults</button>
        </div>
      ` : p.positions.map(pos => `
        <div class="pos-row" style="cursor:pointer" onclick='openVaultDetail("${pos.vaultId}")'>
          <span class="pos-row__hex" style="background:${pos.color}"></span>
          <div>
            <div class="pos-row__name">${escapeHtml(pos.vaultName)}</div>
            <div class="pos-row__sub">Deposited ${fmtRelative(pos.depositedAt)}</div>
          </div>
          <div class="pos-row__val desk-only"><div class="k">Deposited</div><div class="v">${fmtUSD(pos.amount)}</div></div>
          <div class="pos-row__val"><div class="k">Value</div><div class="v">${fmtUSD(pos.currentValue)}</div></div>
          <div class="pos-row__val"><div class="k">PnL</div><div class="v ${pos.pnlPct >= 0 ? 'pos' : 'neg'}" style="color:${pos.pnlPct >= 0 ? 'var(--pos)' : 'var(--neg)'}">${fmtPct(pos.pnlPct)}</div></div>
        </div>
      `).join('')}
    </div>
  `;
}

// ------ Manager Studio ------
async function renderStudio() {
  if (!App.walletFull) {
    view.innerHTML = `
      <div class="empty-state">
        <div class="empty-state__icon"><svg viewBox="0 0 24 24" fill="currentColor" width="36" height="36"><path d="M12 2l2.39 4.84L20 8l-4 3.9L17 18l-5-2.6L7 18l1-6.1L4 8l5.61-1.16L12 2z"/></svg></div>
        <h3>Connect your wallet</h3>
        <p>Only connected fund managers can deploy encrypted vaults.</p>
        <button class="btn btn--primary" onclick="document.getElementById('connect-btn').click()">Connect wallet</button>
      </div>
    `;
    return;
  }
  view.innerHTML = `
    <div class="card">
      <div class="card__head">
        <div>
          <div class="card__title">Deploy an encrypted vault</div>
          <div class="card__sub">Your strategy is split into shares and sealed via MPC. LPs never see the alpha.</div>
        </div>
      </div>

      <div class="form-grid" style="max-width:640px">
        <div class="form-row">
          <div class="form-field">
            <label>Vault name</label>
            <input type="text" id="vlt-name" placeholder="e.g. Ghost Pepper Alpha" maxlength="40"/>
          </div>
          <div class="form-field">
            <label>Short description</label>
            <input type="text" id="vlt-sub" placeholder="e.g. Delta-neutral perps" maxlength="30"/>
          </div>
        </div>

        <div class="form-row">
          <div class="form-field">
            <label>Risk tier</label>
            <select id="vlt-risk">
              <option value="Low">Low — capital preservation</option>
              <option value="Medium" selected>Medium — balanced</option>
              <option value="High">High — aggressive</option>
            </select>
          </div>
          <div class="form-field">
            <label>Accent color</label>
            <div class="color-picker" id="vlt-colors">
              ${['#f97316','#fbbf24','#fb923c','#ef4444','#a16207','#dc2626','#8b5cf6','#10b981'].map((c,i) => `
                <div class="color-swatch ${i === 0 ? 'active' : ''}" data-color="${c}" style="background:${c}"></div>
              `).join('')}
            </div>
          </div>
        </div>

        <div class="form-field">
          <label>Strategy (encrypted via MPC)</label>
          <textarea id="vlt-strategy" placeholder="Describe your trading strategy. This will be split into secret shares and sealed — LPs will only see verified performance, never the strategy itself." maxlength="400"></textarea>
        </div>

        <button class="btn btn--primary btn--lg" id="deploy-vault">
          <svg viewBox="0 0 24 24" fill="none" width="14" height="14"><path d="M6 10V7a6 6 0 0112 0v3M5 10h14a1 1 0 011 1v9a1 1 0 01-1 1H5a1 1 0 01-1-1v-9a1 1 0 011-1z" stroke="currentColor" stroke-width="1.6"/></svg>
          Encrypt & deploy vault
        </button>

        <div style="font-size:12px;color:var(--muted);line-height:1.5">
          Zero-knowledge attestations prove your performance to LPs without leaking positions. Manager fees (20% performance / 2% management) accrue when verified PnL is positive.
        </div>
      </div>
    </div>
  `;

  let selectedColor = '#f97316';
  $$('.color-swatch').forEach(s => s.addEventListener('click', () => {
    $$('.color-swatch').forEach(x => x.classList.remove('active'));
    s.classList.add('active');
    selectedColor = s.dataset.color;
  }));

  $('#deploy-vault').addEventListener('click', async () => {
    const name = $('#vlt-name').value.trim();
    const sub = $('#vlt-sub').value.trim();
    const strategy = $('#vlt-strategy').value.trim();
    const risk = $('#vlt-risk').value;
    if (!name || !strategy) { toast('Name and strategy required', true); return; }

    await runMpcAnimation(
      'Deploying encrypted vault',
      `Sealing "${name}" across Arcium's compute network`,
      [
        { delay: 400, text: '> parsing strategy declaration…', cls: 'label' },
        { delay: 600, text: '> splitting into 3-of-3 secret shares' },
        { delay: 400, text: '  share #1 → node-alpha.arcium.xyz' },
        { delay: 300, text: '  share #2 → node-beta.arcium.xyz' },
        { delay: 300, text: '  share #3 → node-gamma.arcium.xyz' },
        { delay: 600, text: '> generating ZK commitment…', cls: 'label' },
        { delay: 700, text: '> registering vault on Solana program' },
      ]
    );

    try {
      const res = await backend().createVault({
        name, sub, strategy, risk, color: selectedColor, manager: App.walletFull
      });
      const log = $('#mpc-log');
      const l1 = document.createElement('div');
      l1.className = 'mpc-log__line success';
      l1.textContent = `✓ vault deployed · ${res.vault.id}`;
      log.appendChild(l1);
      const l2 = document.createElement('div');
      l2.className = 'mpc-log__line hash';
      l2.textContent = `attestation: ${res.attestation}`;
      log.appendChild(l2);
      toast(`Vault "${name}" deployed`);
      setTimeout(() => {
        $('#mpc-modal').classList.remove('show');
        switchView('vaults');
      }, 1800);
    } catch (err) {
      toast(err.message, true);
      $('#mpc-modal').classList.remove('show');
    }
  });
}

// ------ Activity ------
async function renderActivity() {
  const { activity } = await backend().activity(50);
  view.innerHTML = `
    <div class="card">
      <div class="card__head">
        <div>
          <div class="card__title">MPC Computation Log</div>
          <div class="card__sub">${App.mode === 'demo' ? 'Your local activity · lives in this browser' : 'Shared log across all users of this deployment'}</div>
        </div>
        ${App.mode === 'demo' ? `<button class="filter-btn" id="reset-demo">Reset demo data</button>` : ''}
      </div>
      ${activity.length === 0 ? `
        <div class="empty-state">
          <h3>No MPC events yet</h3>
          <p>Deposit, withdraw, or deploy a vault to generate activity.</p>
        </div>
      ` : `
        <div class="activity-list">
          ${activity.map(a => actItem(a)).join('')}
        </div>
      `}
    </div>
  `;
  $('#reset-demo')?.addEventListener('click', async () => {
    if (!confirm('Reset all demo data? This will clear vaults, positions, and activity.')) return;
    await DemoBackend.resetDemo();
    toast('Demo data reset');
    renderView();
  });
}

// ==========================================================
// HEX BACKGROUND (reused from landing)
// ==========================================================
(() => {
  const canvas = $('#hex-bg');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  let w, h, hexes = [];
  const mouse = { x: -9999, y: -9999 };
  const HEX_SIZE = 22;
  const SPX = HEX_SIZE * Math.sqrt(3);
  const SPY = HEX_SIZE * 1.5;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth; h = window.innerHeight;
    canvas.width = w * dpr; canvas.height = h * dpr;
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    ctx.setTransform(1,0,0,1,0,0);
    ctx.scale(dpr, dpr);
    hexes = [];
    const cols = Math.ceil(w / SPX) + 2;
    const rows = Math.ceil(h / SPY) + 2;
    for (let r = -1; r < rows; r++) for (let c = -1; c < cols; c++) {
      hexes.push({
        x: c * SPX + (r % 2 ? SPX / 2 : 0), y: r * SPY,
        baseAlpha: 0.02 + Math.random() * 0.03,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }
  function drawHex(cx, cy, size, strokeA, fillA) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i - Math.PI / 2;
      const x = cx + size * Math.cos(a), y = cy + size * Math.sin(a);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    if (fillA > 0) { ctx.fillStyle = `rgba(249,115,22,${fillA})`; ctx.fill(); }
    ctx.strokeStyle = `rgba(251,146,60,${strokeA})`;
    ctx.lineWidth = 1; ctx.stroke();
  }
  let t = 0;
  function animate() {
    ctx.clearRect(0, 0, w, h);
    t += 0.008;
    for (const hx of hexes) {
      const dx = hx.x - mouse.x, dy = hx.y - mouse.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const prox = Math.max(0, 1 - dist / 160);
      const shimmer = (Math.sin(t + hx.phase) * 0.5 + 0.5) * 0.02;
      drawHex(hx.x, hx.y, HEX_SIZE * 0.9, hx.baseAlpha + shimmer + prox * 0.4, prox * 0.06);
    }
    requestAnimationFrame(animate);
  }
  window.addEventListener('resize', resize);
  window.addEventListener('mousemove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });
  window.addEventListener('mouseleave', () => { mouse.x = -9999; mouse.y = -9999; });
  window.addEventListener('touchmove', (e) => { if (e.touches[0]) { mouse.x = e.touches[0].clientX; mouse.y = e.touches[0].clientY; } }, { passive: true });
  resize(); animate();
})();

// ==========================================================
// INIT
// ==========================================================
$$('.mode-switch__btn').forEach(b => b.classList.toggle('active', b.dataset.mode === App.mode));
updateModeUI();
renderView();

// Expose for inline handlers
window.switchView = switchView;
