const express = require('express');
const cors = require('cors');
const StellarSdk = require('@stellar/stellar-sdk');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

const cooldowns = new Map(); // publicKey -> timestamp
const COOLDOWN_MS = 60 * 60 * 1000; // 1 hour

app.post('/api/fund', async (req, res) => {
  const { publicKey } = req.body || {};

  // TODO(1): Validate that publicKey is a valid Stellar Ed25519 address using StellarSdk.StrKey.isValidEd25519PublicKey
  if (!publicKey) {
    return res.status(400).json({ error: 'publicKey is required' });
  }

  // TODO(2): Enforce COOLDOWN_MS per publicKey AND per req.ip (currently cooldowns map is never checked or populated)

  try {
    const resp = await fetch(`https://friendbot.stellar.org?addr=${encodeURIComponent(publicKey)}`);
    const data = await resp.json();
    // TODO(3): Persist funded history to disk or JSON file and handle HTTP 400 (already funded) cleanly
    res.json({ ok: resp.ok, status: resp.status, data });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/stats', (req, res) => {
  // TODO(4): Return real count of funded wallets, total XLM dispensed, and recent requests
  res.json({ fundedCount: cooldowns.size, message: 'Not fully implemented' });
});

app.listen(3101, () => console.log('Faucet Dispatcher running on http://localhost:3101'));
