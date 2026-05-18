const express = require('express');
const { requireEnv } = require('../_shared/lib/env');
requireEnv('GHL_API_KEY', 'GHL_LOCATION_ID');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: false }));

// --- Health ---
app.get('/health', (req, res) => res.json({ status: 'ok', service: 'SERVICE_NAME' }));
app.get('/', (req, res) => res.json({ service: 'SERVICE_NAME', version: '1.0.0' }));

// --- Orchestrator Liveness ---
app.all('/run', (req, res) => {
  res.json({ status: 'acknowledged' });
});

app.all('/webhook/heartbeat', (req, res) => {
  res.json({ status: 'alive', uptime: process.uptime() });
});

// --- Business Webhooks (add yours below) ---

app.post('/webhook/example', async (req, res) => {
  try {
    if (req.body._smokeTest || req.headers['x-smoke-test'] === 'true') {
      return res.json({ ok: true, smokeTest: true });
    }

    const { contactId, type } = req.body;
    console.log(`[webhook/example] contactId=${contactId} type=${type}`);

    // TODO: your business logic here

    res.json({ success: true });
  } catch (err) {
    console.error(`[webhook/example] Error:`, err);
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => console.log(`[SERVICE_NAME] listening on :${PORT}`));
