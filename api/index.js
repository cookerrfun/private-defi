// Vercel serverless function — /api
// Handles all backend actions via ?action= query param.
// Shared in-memory state within this function instance.
// For production-grade persistence, swap the `state` object for Vercel KV or Postgres.

const SEED_VAULTS = [
  { id: 'vlt_pepper',   name: 'Pepper Alpha',      sub: 'Market-neutral',     manager: '0x7f…c21a', tvl: 42800000, pnl30: 18.74, sharpe: 2.41, risk: 'Low',    color: '#f97316', positionsEnc: 8, strategy: 'Delta-neutral pairs trading across SOL/USDC perps.' },
  { id: 'vlt_saffron',  name: 'Saffron Basis',     sub: 'Delta-neutral basis',manager: '0xa2…91ff', tvl: 31200000, pnl30: 12.18, sharpe: 3.02, risk: 'Low',    color: '#fbbf24', positionsEnc: 6, strategy: 'Funding-rate harvesting via perp/spot basis on Jupiter Perps.' },
  { id: 'vlt_molten',   name: 'Molten Perp',       sub: 'Directional perp',   manager: '0x3b…4d09', tvl: 19400000, pnl30: 27.10, sharpe: 1.84, risk: 'High',   color: '#fb923c', positionsEnc: 9, strategy: 'Momentum-following on SOL/BTC perps with trailing stops.' },
  { id: 'vlt_cayenne',  name: 'Cayenne LST',       sub: 'LST yield overlay',  manager: '0xcc…ae73', tvl: 14900000, pnl30: 9.42,  sharpe: 4.12, risk: 'Low',    color: '#ef4444', positionsEnc: 5, strategy: 'JitoSOL-mSOL LP with borrow-leveraged yield overlay.' },
  { id: 'vlt_cumin',    name: 'Cumin Systematic',  sub: 'ML systematic',      manager: '0x90…7b22', tvl: 8600000,  pnl30: -2.11, sharpe: 0.76, risk: 'Medium', color: '#a16207', positionsEnc: 7, strategy: 'ML-driven cross-asset rotation on a 4-hour signal window.' },
  { id: 'vlt_tabasco',  name: 'Tabasco Vol',       sub: 'Vol harvesting',     manager: '0x11…0e44', tvl: 6300000,  pnl30: 14.89, sharpe: 2.15, risk: 'Medium', color: '#dc2626', positionsEnc: 6, strategy: 'Short-vol strangles on ETH/SOL options, hedged delta.' },
];

// Module-level state (shared within a warm serverless instance)
// For demo — resets on cold start. See README for upgrading to Vercel KV.
globalThis.__COOKER_STATE__ = globalThis.__COOKER_STATE__ || {
  vaults: JSON.parse(JSON.stringify(SEED_VAULTS)),
  positions: {},  // { wallet: { vaultId: { amount, depositedAt, receiptTokens } } }
  activity: [],   // recent MPC events
  nextId: 1,
};
const state = globalThis.__COOKER_STATE__;

// Helpers
function totalTvl() { return state.vaults.reduce((s, v) => s + v.tvl, 0); }
function logEvent(type, meta = {}) {
  const ev = { id: `evt_${Date.now()}_${state.nextId++}`, type, ts: Date.now(), ...meta };
  state.activity.unshift(ev);
  if (state.activity.length > 100) state.activity.length = 100;
  return ev;
}
function computeShares(amount) {
  // Simulate MPC secret-sharing: split amount into 3 shares that sum to amount
  const s1 = Math.floor(amount * (0.25 + Math.random() * 0.2));
  const s2 = Math.floor((amount - s1) * (0.4 + Math.random() * 0.3));
  const s3 = amount - s1 - s2;
  return [s1, s2, s3];
}
function fakeHash() {
  const chars = '0123456789abcdef';
  let h = '0x';
  for (let i = 0; i < 40; i++) h += chars[Math.floor(Math.random() * 16)];
  return h;
}
function sendJson(res, status, body) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Content-Type', 'application/json');
  res.status(status).send(JSON.stringify(body));
}

export default async function handler(req, res) {
  // CORS preflight
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    return res.status(204).end();
  }

  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const action = url.searchParams.get('action') || 'status';

  // POST bodies
  let body = {};
  if (req.method === 'POST') {
    try {
      body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    } catch { body = {}; }
  }

  try {
    switch (action) {
      case 'status': {
        return sendJson(res, 200, {
          ok: true,
          mode: 'live',
          vaultCount: state.vaults.length,
          tvl: totalTvl(),
          activityCount: state.activity.length,
          note: 'Shared backend. State resets on cold start. See README for KV upgrade.',
        });
      }

      case 'vaults': {
        return sendJson(res, 200, { vaults: state.vaults, totalTvl: totalTvl() });
      }

      case 'vault': {
        const id = url.searchParams.get('id');
        const vault = state.vaults.find(v => v.id === id);
        if (!vault) return sendJson(res, 404, { error: 'Vault not found' });
        return sendJson(res, 200, { vault });
      }

      case 'portfolio': {
        const wallet = url.searchParams.get('wallet');
        if (!wallet) return sendJson(res, 400, { error: 'wallet required' });
        const positions = state.positions[wallet] || {};
        const enriched = Object.entries(positions).map(([vaultId, pos]) => {
          const vault = state.vaults.find(v => v.id === vaultId);
          if (!vault) return null;
          const currentValue = pos.amount * (1 + vault.pnl30 / 100);
          return { vaultId, vaultName: vault.name, color: vault.color, ...pos, currentValue, pnlPct: vault.pnl30 };
        }).filter(Boolean);
        const totalDeposited = enriched.reduce((s, p) => s + p.amount, 0);
        const totalValue = enriched.reduce((s, p) => s + p.currentValue, 0);
        return sendJson(res, 200, {
          wallet,
          positions: enriched,
          totalDeposited,
          totalValue,
          pnl: totalValue - totalDeposited,
          pnlPct: totalDeposited > 0 ? ((totalValue - totalDeposited) / totalDeposited) * 100 : 0,
        });
      }

      case 'activity': {
        const limit = parseInt(url.searchParams.get('limit') || '20', 10);
        return sendJson(res, 200, { activity: state.activity.slice(0, limit) });
      }

      case 'deposit': {
        if (req.method !== 'POST') return sendJson(res, 405, { error: 'POST only' });
        const { wallet, vaultId, amount } = body;
        if (!wallet || !vaultId || !amount || amount <= 0) {
          return sendJson(res, 400, { error: 'wallet, vaultId, amount required' });
        }
        const vault = state.vaults.find(v => v.id === vaultId);
        if (!vault) return sendJson(res, 404, { error: 'Vault not found' });

        const shares = computeShares(amount);
        const attestation = fakeHash();

        state.positions[wallet] = state.positions[wallet] || {};
        const existing = state.positions[wallet][vaultId];
        state.positions[wallet][vaultId] = {
          amount: (existing?.amount || 0) + amount,
          depositedAt: existing?.depositedAt || Date.now(),
          receiptTokens: (existing?.receiptTokens || 0) + amount,
        };
        vault.tvl += amount;

        const ev = logEvent('deposit', {
          wallet: wallet.slice(0, 6) + '…' + wallet.slice(-4),
          vaultId, vaultName: vault.name, amount, shares, attestation
        });

        return sendJson(res, 200, {
          success: true,
          position: state.positions[wallet][vaultId],
          shares, attestation,
          event: ev,
        });
      }

      case 'withdraw': {
        if (req.method !== 'POST') return sendJson(res, 405, { error: 'POST only' });
        const { wallet, vaultId, amount } = body;
        if (!wallet || !vaultId || !amount || amount <= 0) {
          return sendJson(res, 400, { error: 'wallet, vaultId, amount required' });
        }
        const vault = state.vaults.find(v => v.id === vaultId);
        if (!vault) return sendJson(res, 404, { error: 'Vault not found' });
        const pos = state.positions[wallet]?.[vaultId];
        if (!pos || pos.amount < amount) return sendJson(res, 400, { error: 'Insufficient position' });

        pos.amount -= amount;
        pos.receiptTokens -= amount;
        vault.tvl -= amount;
        if (pos.amount <= 0) delete state.positions[wallet][vaultId];

        const attestation = fakeHash();
        const ev = logEvent('withdraw', {
          wallet: wallet.slice(0, 6) + '…' + wallet.slice(-4),
          vaultId, vaultName: vault.name, amount, attestation
        });

        return sendJson(res, 200, { success: true, attestation, event: ev });
      }

      case 'createVault': {
        if (req.method !== 'POST') return sendJson(res, 405, { error: 'POST only' });
        const { name, sub, strategy, manager, risk, color } = body;
        if (!name || !strategy || !manager) return sendJson(res, 400, { error: 'name, strategy, manager required' });
        const newVault = {
          id: `vlt_${Date.now().toString(36)}`,
          name, sub: sub || 'Custom strategy',
          manager: manager.slice(0, 6) + '…' + manager.slice(-4),
          tvl: 0, pnl30: 0, sharpe: 0,
          risk: risk || 'Medium',
          color: color || '#f97316',
          positionsEnc: Math.floor(4 + Math.random() * 6),
          strategy,
          createdAt: Date.now(),
          custom: true,
        };
        state.vaults.unshift(newVault);
        const attestation = fakeHash();
        const ev = logEvent('vaultCreated', { vaultId: newVault.id, vaultName: name, manager: manager.slice(0, 6) + '…' + manager.slice(-4), attestation });
        return sendJson(res, 200, { success: true, vault: newVault, attestation, event: ev });
      }

      default:
        return sendJson(res, 400, { error: `Unknown action: ${action}` });
    }
  } catch (err) {
    console.error('API error:', err);
    return sendJson(res, 500, { error: err.message || 'Internal error' });
  }
}
