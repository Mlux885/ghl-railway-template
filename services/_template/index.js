const express = require('express');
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
