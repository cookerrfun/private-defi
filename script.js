/* =========================================================
   COOKER · Interactive layer
   - Hex grid background that responds to mouse
   - Solana wallet connection (Phantom / Solflare / Backpack)
   - Mobile menu
   - Toast notifications
   ========================================================= */

// ---------- Toast ----------
const toastEl = document.getElementById('toast');
let toastTimer;
function toast(msg, isError = false) {
  toastEl.textContent = msg;
  toastEl.classList.toggle('error', isError);
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 3600);
}

// ---------- Mobile menu ----------
const menuBtn = document.getElementById('menu-btn');
const mobileMenu = document.getElementById('mobile-menu');
menuBtn.addEventListener('click', () => {
  menuBtn.classList.toggle('active');
  mobileMenu.classList.toggle('active');
});
mobileMenu.querySelectorAll('a').forEach(a => {
  a.addEventListener('click', () => {
    menuBtn.classList.remove('active');
    mobileMenu.classList.remove('active');
  });
});

// ---------- Solana wallet connection ----------
// We detect Phantom, Solflare, Backpack. Whichever injects a provider first wins.
// For production, swap this for @solana/wallet-adapter — this minimal version keeps the bundle small.

function getSolanaProvider() {
  if (typeof window === 'undefined') return null;
  // Phantom (most common)
  if (window.phantom?.solana?.isPhantom) return { provider: window.phantom.solana, name: 'Phantom' };
  if (window.solana?.isPhantom)          return { provider: window.solana, name: 'Phantom' };
  // Solflare
  if (window.solflare?.isSolflare)       return { provider: window.solflare, name: 'Solflare' };
  // Backpack
  if (window.backpack?.isBackpack)       return { provider: window.backpack, name: 'Backpack' };
  // Generic injected Solana provider
  if (window.solana)                     return { provider: window.solana, name: 'Solana wallet' };
  return null;
}

function shortAddr(pubkey) {
  const s = pubkey.toString();
  return s.slice(0, 4) + '…' + s.slice(-4);
}

async function connectWallet() {
  const found = getSolanaProvider();
  if (!found) {
    toast('No Solana wallet detected. Opening Phantom download…', true);
    setTimeout(() => window.open('https://phantom.app/', '_blank'), 900);
    return;
  }
  try {
    // Solflare requires explicit connect; Phantom accepts both
    const resp = await found.provider.connect();
    const pubkey = resp?.publicKey || found.provider.publicKey;
    if (!pubkey) throw new Error('No public key returned');

    const addr = shortAddr(pubkey);
    setConnectedUI(addr);
    toast(`Connected to ${found.name} · ${addr}`);

    // Listen for disconnect
    found.provider.on?.('disconnect', () => {
      setConnectedUI(null);
      toast('Wallet disconnected');
    });
  } catch (err) {
    console.error(err);
    toast(err?.message || 'Failed to connect wallet', true);
  }
}

async function disconnectWallet() {
  const found = getSolanaProvider();
  if (found?.provider?.disconnect) {
    try { await found.provider.disconnect(); } catch {}
  }
  setConnectedUI(null);
  toast('Wallet disconnected');
}

function setConnectedUI(addr) {
  const buttons = [document.getElementById('connect-btn'), document.getElementById('connect-btn-mobile')];
  buttons.forEach(btn => {
    if (!btn) return;
    const label = btn.querySelector('span:last-child') || btn.querySelector('#connect-label');
    if (addr) {
      btn.classList.add('connected');
      if (label) label.textContent = addr;
    } else {
      btn.classList.remove('connected');
      if (label) label.textContent = 'Connect wallet';
    }
  });
}

document.getElementById('connect-btn').addEventListener('click', () => {
  const btn = document.getElementById('connect-btn');
  if (btn.classList.contains('connected')) disconnectWallet(); else connectWallet();
});
document.getElementById('connect-btn-mobile').addEventListener('click', () => {
  const btn = document.getElementById('connect-btn-mobile');
  if (btn.classList.contains('connected')) disconnectWallet(); else connectWallet();
});

// Try eager-connect if the user has already approved this site in their wallet
window.addEventListener('load', async () => {
  const found = getSolanaProvider();
  if (!found) return;
  try {
    const resp = await found.provider.connect?.({ onlyIfTrusted: true });
    const pubkey = resp?.publicKey || found.provider.publicKey;
    if (pubkey) setConnectedUI(shortAddr(pubkey));
  } catch {
    // silent — user hasn't trusted yet
  }
});

// ---------- Hex grid background ----------
(() => {
  const canvas = document.getElementById('hex-bg');
  const ctx = canvas.getContext('2d');
  let w, h, hexes = [], mouse = { x: -9999, y: -9999 };
  const HEX_SIZE = 26;               // radius
  const HEX_SPACING_X = HEX_SIZE * Math.sqrt(3);
  const HEX_SPACING_Y = HEX_SIZE * 1.5;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    ctx.scale(dpr, dpr);
    buildHexes();
  }

  function buildHexes() {
    hexes = [];
    const cols = Math.ceil(w / HEX_SPACING_X) + 2;
    const rows = Math.ceil(h / HEX_SPACING_Y) + 2;
    for (let r = -1; r < rows; r++) {
      for (let c = -1; c < cols; c++) {
        const x = c * HEX_SPACING_X + (r % 2 ? HEX_SPACING_X / 2 : 0);
        const y = r * HEX_SPACING_Y;
        hexes.push({
          x, y,
          baseAlpha: 0.03 + Math.random() * 0.04,
          phase: Math.random() * Math.PI * 2,
          seed: Math.random()
        });
      }
    }
  }

  function drawHex(cx, cy, size, strokeAlpha, fillAlpha) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i - Math.PI / 2;
      const x = cx + size * Math.cos(a);
      const y = cy + size * Math.sin(a);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    if (fillAlpha > 0) {
      ctx.fillStyle = `rgba(249, 115, 22, ${fillAlpha})`;
      ctx.fill();
    }
    ctx.strokeStyle = `rgba(251, 146, 60, ${strokeAlpha})`;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  let t = 0;
  function animate() {
    ctx.clearRect(0, 0, w, h);
    t += 0.008;

    for (const hx of hexes) {
      const dx = hx.x - mouse.x;
      const dy = hx.y - mouse.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const proximity = Math.max(0, 1 - dist / 180);

      const shimmer = (Math.sin(t + hx.phase) * 0.5 + 0.5) * 0.03;
      const strokeAlpha = hx.baseAlpha + shimmer + proximity * 0.5;
      const fillAlpha = proximity * 0.08;

      drawHex(hx.x, hx.y, HEX_SIZE * 0.92, strokeAlpha, fillAlpha);
    }
    requestAnimationFrame(animate);
  }

  window.addEventListener('resize', resize);
  window.addEventListener('mousemove', (e) => {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
  });
  window.addEventListener('mouseleave', () => {
    mouse.x = -9999; mouse.y = -9999;
  });
  // Touch — sample move for mobile interactivity
  window.addEventListener('touchmove', (e) => {
    if (e.touches[0]) {
      mouse.x = e.touches[0].clientX;
      mouse.y = e.touches[0].clientY;
    }
  }, { passive: true });

  resize();
  animate();
})();

// ---------- Fade-in on scroll for sections ----------
if ('IntersectionObserver' in window) {
  const io = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.style.opacity = '1';
        entry.target.style.transform = 'translateY(0)';
        io.unobserve(entry.target);
      }
    });
  }, { threshold: 0.1, rootMargin: '0px 0px -50px 0px' });

  document.querySelectorAll('.feat, .how-step, .vault-table, .pool-card').forEach(el => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(20px)';
    el.style.transition = 'opacity 0.6s cubic-bezier(0.4, 0, 0.2, 1), transform 0.6s cubic-bezier(0.4, 0, 0.2, 1)';
    io.observe(el);
  });
}
