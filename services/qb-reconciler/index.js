const express = require('express');
const multer = require('multer');
const app = express();
const PORT = process.env.PORT || 3000;
const upload = multer({ storage: multer.memoryStorage() });

app.use(express.json({ limit: '5mb' }));

app.get('/health', (req, res) => res.json({ status: 'ok', service: 'qb-reconciler' }));
app.get('/', (req, res) => res.json({ service: 'qb-reconciler', version: '1.0.0' }));

// Trigger reconciliation run
app.post('/run', async (req, res) => {
  try {
    console.log('[run] Starting reconciliation...');

    // TODO: Fetch QuickBooks transactions
    // TODO: Fetch Monday Finance board items
    // TODO: Compare and flag discrepancies
    // TODO: Post report to Slack

    res.json({ success: true, message: 'Reconciliation started' });
  } catch (err) {
    console.error('[run] Error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Heartbeat for orchestrator
app.post('/webhook/heartbeat', async (req, res) => {
  res.json({ status: 'alive', uptime: process.uptime() });
});

// Photo-based check intake
app.post('/webhook/check-photo', upload.single('photo'), async (req, res) => {
  try {
    const file = req.file;
    console.log(`[check-photo] Received ${file?.originalname} (${file?.size} bytes)`);

    // TODO: OCR the check image
    // TODO: Extract amount, payee, check number
    // TODO: Match to QuickBooks expected payment
    // TODO: Update Monday Finance board

    res.json({ success: true });
  } catch (err) {
    console.error('[check-photo] Error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Monday Finance board change
app.post('/webhook/monday-finance-change', async (req, res) => {
  try {
    const { event, itemId, columnId, value } = req.body;
    console.log(`[monday-finance-change] item=${itemId} col=${columnId}`);

    // TODO: Sync change to QuickBooks
    // TODO: Update Supabase ledger

    res.json({ success: true });
  } catch (err) {
    console.error('[monday-finance-change] Error:', err);
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => console.log(`[qb-reconciler] listening on :${PORT}`));
