# 🍳 Cooker — Confidential vaults for onchain funds

**Private DeFi built on Arcium's MPC.** Fund managers deploy encrypted strategies. LPs see verified performance, never the alpha.

- 🐦 X: [x.com/cookerrfun](https://x.com/cookerrfun)
- 💻 GitHub: [github.com/cookerrfun](https://github.com/cookerrfun)
- 💰 Buy $COOK: [gmgn.ai](https://gmgn.ai)

---

## 📦 What's inside

```
cooker/
├── index.html         ← landing page
├── app.html           ← full SPA: dashboard, vaults, portfolio, manager studio
├── style.css          ← site styles
├── app.css            ← app-specific styles
├── script.js          ← landing page logic
├── app.js             ← app SPA + dual-backend data layer
├── api/
│   └── index.js       ← Vercel serverless function (real backend)
├── favicon.ico
├── vercel.json
├── assets/
│   ├── logo.png
│   ├── banner.png
│   └── favicon.png
└── README.md
```

---

## 🎯 App features

Click **"Launch app"** on the landing page and you land in a full SPA with five views:

- **Dashboard** — TVL, portfolio value, top-performing vaults, recent MPC activity
- **Vaults** — filterable list (by risk tier), click any vault to see details & deposit
- **Portfolio** — your positions, PnL, current value
- **Manager Studio** — deploy your own encrypted vault with a strategy description
- **MPC Activity** — shared log of all encryption/decryption events

Each deposit, withdrawal, and vault deployment plays an animated MPC simulation showing:
- secret-sharing the input across three nodes
- generating a zero-knowledge attestation
- publishing the result to Solana

---

## 🔧 Demo mode vs Live mode

A toggle in the sidebar lets you flip between two backends. **Same UI, same actions** — only the storage differs.

| Mode | Storage | Shared across users? | Persists? | Needs setup? |
|------|---------|----------------------|-----------|--------------|
| **Demo** | Browser localStorage | No (per device) | Yes (until you clear browser data) | No |
| **Live** | Vercel serverless (in-memory) | Yes (all visitors see the same data) | Resets on function cold-start | No |

**When to use which:**
- **Demo** — local testing, personal experimentation, offline use. Also lets users without a wallet try the flow: it auto-generates a demo wallet address.
- **Live** — shared global state. Great for showing deposits building up across multiple users in real time. Caveat: Vercel's free tier uses ephemeral in-memory storage (cold starts every ~15 min reset state).

### Upgrading Live mode to persistent storage

To keep Live-mode state across deployments, swap the in-memory state in `api/index.js` for **Vercel KV** (free Redis):

1. Vercel dashboard → your project → **Storage** tab → **Create Database** → KV
2. Vercel auto-injects `KV_REST_API_URL` and `KV_REST_API_TOKEN` env vars
3. Replace the `globalThis.__COOKER_STATE__` object with `@vercel/kv` reads/writes:
   ```js
   import { kv } from '@vercel/kv';
   // instead of state.vaults, use await kv.get('vaults') / await kv.set('vaults', ...)
   ```
4. Push to GitHub — Vercel auto-redeploys

---

## 🚀 Deploy — no terminal required

### Part 1 — GitHub (5 min)

1. Unzip this project somewhere you'll remember.
2. Sign up at [github.com](https://github.com) if you haven't.
3. Click the **"+"** icon (top-right) → **"New repository"**.
4. Name it `cooker`, public, **do not** add a README.
5. Click **"Create repository"**.
6. On the repo page, click **"uploading an existing file"** (middle of the page).
7. Drag **every file inside** the unzipped `cooker` folder into the browser — make sure `api/` and `assets/` folders come with their contents.
8. Scroll down, write `first upload` as the commit message, click **"Commit changes"**.

### Part 2 — Vercel (3 min)

1. Go to [vercel.com](https://vercel.com) → **Sign Up** → **Continue with GitHub**.
2. After login: **Add New...** → **Project**.
3. Find your `cooker` repo → **Import**.
4. On the config screen, **leave everything empty**. Just click **Deploy**.
5. In ~30 seconds you'll have a live URL.

Vercel automatically detects `/api/index.js` and deploys it as a serverless function. No build step, no configuration.

### Test the backend

Visit `https://your-url.vercel.app/api?action=status` — you should get JSON like:
```json
{"ok":true,"mode":"live","vaultCount":6,"tvl":123200000,...}
```

If that works, the Live mode toggle in the sidebar is wired up.

### Updating the site later

Edit files on GitHub (pencil icon on any file) or re-upload via **Add file → Upload files**. Every commit triggers an auto-redeploy within ~30 seconds.

---

## 🔌 Wallet connection

Detects **Phantom**, **Solflare**, **Backpack** in that order. In demo mode, if no wallet is installed, the app generates a fake wallet address so users can still try everything end-to-end.

For production transaction signing, replace the manual provider detection in `app.js` with [`@solana/wallet-adapter`](https://github.com/anza-xyz/wallet-adapter).

---

## 🎨 Customization

### Change colors
`style.css` top → `:root { --orange: #f97316; ... }` — change once, updates everywhere.

### Change seed vault data
Edit the `SEED_VAULTS` array in both `app.js` and `api/index.js` (demo + live share the same structure).

### Add a custom domain
Vercel dashboard → your project → **Settings → Domains** → add your domain → follow DNS instructions.

---

## 🔐 About this being a real protocol

The UI, MPC animations, encryption flows, manager studio, and serverless state machine are **fully wired**. What this repo is **not**:

- It does **not** connect to Arcium's real MPC network
- Vault positions/PnL are seeded mock data, not real market positions
- Deposits do not move real tokens on Solana

To take this to mainnet you'd need to: (1) write Anchor programs for vault accounting, (2) integrate Arcium's MXE runtime for actual secret sharing, (3) connect Pyth/Jupiter for real price routing. The frontend, data model, and UX flow here are production-ready.

---

## 📄 License

MIT — do what you want.
