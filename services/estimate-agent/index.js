const express = require('express');
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

app.get('/health', (req, res) => res.json({ status: 'ok', service: 'estimate-agent' }));
app.get('/', (req, res) => res.json({ service: 'estimate-agent', version: '1.0.0' }));
app.all('/run', (req, res) => res.json({ status: 'acknowledged' }));
app.all('/webhook/heartbeat', (req, res) => res.json({ status: 'alive', uptime: process.uptime() }));

// Main estimate trigger — GHL opportunity reaches estimate stage
app.post('/webhook', async (req, res) => {
  try {
    const { contactId, opportunityId } = req.body;
    console.log(`[webhook] estimate trigger contactId=${contactId} oppId=${opportunityId}`);

    // TODO: Fetch conversation history from GHL
    // TODO: Extract vehicle info + damage description
    // TODO: Fetch photos if available
    // TODO: Generate AI estimate (Claude/GPT)
    // TODO: Post estimate to GHL custom fields
    // TODO: Notify Slack

    res.json({ success: true });
  } catch (err) {
    console.error('[webhook] Error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Assign call to specific estimator
app.post('/webhook/call-assign', async (req, res) => {
  try {
    const { contactId, assigneeId } = req.body;
    console.log(`[call-assign] contactId=${contactId} assignee=${assigneeId}`);

    // TODO: Update GHL opportunity assigned user
    // TODO: Notify assignee via Slack

    res.json({ success: true });
  } catch (err) {
    console.error('[call-assign] Error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Explicit estimate request (from form, tag, or manual trigger)
app.post('/webhook/estimate-request', async (req, res) => {
  try {
    const { contactId, source } = req.body;
    console.log(`[estimate-request] contactId=${contactId} source=${source}`);

    // TODO: Same as /webhook but with different source tracking

    res.json({ success: true });
  } catch (err) {
    console.error('[estimate-request] Error:', err);
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => console.log(`[estimate-agent] listening on :${PORT}`));
