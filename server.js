const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const StellarSdk = require('@stellar/stellar-sdk');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

const COOLDOWN_MS = 60 * 60 * 1000; // 1 hour
const DB_FILE = path.join(__dirname, 'faucet_history.json');

const addrCooldowns = new Map();
const ipCooldowns = new Map();

function loadHistory() {
  if (!fs.existsSync(DB_FILE)) return [];
  try { return JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch { return []; }
}

function saveHistory(items) {
  fs.writeFileSync(DB_FILE, JSON.stringify(items.slice(-200), null, 2));
}

function remainingSeconds(map, key) {
  const last = map.get(key);
  if (!last) return 0;
  const elapsed = Date.now() - last;
  return elapsed < COOLDOWN_MS ? Math.ceil((COOLDOWN_MS - elapsed) / 1000) : 0;
}

app.post('/api/fund', async (req, res) => {
  const { publicKey } = req.body || {};
  if (!publicKey || !StellarSdk.StrKey.isValidEd25519PublicKey(String(publicKey).trim())) {
    return res.status(400).json({ error: 'A valid Stellar Ed25519 publicKey (G...) is required' });
  }

  const addr = String(publicKey).trim();
  const clientIp = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket.remoteAddress || 'unknown';

  const addrWait = remainingSeconds(addrCooldowns, addr);
  if (addrWait > 0) {
    return res.status(429).json({ error: 'Address is on cooldown', retryAfterSeconds: addrWait });
  }
  const ipWait = remainingSeconds(ipCooldowns, clientIp);
  if (ipWait > 0) {
    return res.status(429).json({ error: 'IP rate limit reached', retryAfterSeconds: ipWait });
  }

  try {
    const resp = await fetch(`https://friendbot.stellar.org?addr=${encodeURIComponent(addr)}`);
    const data = await resp.json();

    if (resp.status === 400 && JSON.stringify(data).toLowerCase().includes('already')) {
      return res.status(409).json({ ok: false, error: 'Account is already funded on Stellar Testnet', data });
    }
    if (!resp.ok) {
      return res.status(resp.status).json({ ok: false, error: 'Friendbot request failed', data });
    }

    const now = Date.now();
    addrCooldowns.set(addr, now);
    ipCooldowns.set(clientIp, now);

    const history = loadHistory();
    history.push({ publicKey: addr, amountXLM: 10000, txHash: data.hash || null, timestamp: new Date(now).toISOString() });
    saveHistory(history);

    res.json({ ok: true, status: resp.status, publicKey: addr, amountXLM: 10000, txHash: data.hash || null });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/stats', (req, res) => {
  const history = loadHistory();
  res.json({
    fundedCount: history.length,
    totalXlmDispensed: history.length * 10000,
    cooldownSeconds: COOLDOWN_MS / 1000,
    recentRequests: history.slice(-10).reverse()
  });
});

app.listen(3101, () => console.log('Faucet Dispatcher running on http://localhost:3101'));
