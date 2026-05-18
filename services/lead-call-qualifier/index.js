const express = require('express');
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

app.get('/health', (req, res) => res.json({ status: 'ok', service: 'lead-call-qualifier' }));
app.get('/', (req, res) => res.json({ service: 'lead-call-qualifier', version: '1.0.0' }));
app.all('/run', (req, res) => res.json({ status: 'acknowledged' }));
app.all('/webhook/heartbeat', (req, res) => res.json({ status: 'alive', uptime: process.uptime() }));

// Standard call completed — analyze and qualify
app.post('/webhook/call-completed', async (req, res) => {
  try {
    const { contactId, callId, duration, direction } = req.body;
    console.log(`[call-completed] contactId=${contactId} callId=${callId} duration=${duration}s`);

    // TODO: Fetch call transcript from Twilio/Aircall
    // TODO: Analyze with AI — extract intent, vehicle info, damage description
    // TODO: Score lead quality (hot/warm/cold)
    // TODO: Update GHL opportunity stage based on qualification
    // TODO: Post summary to Slack

    res.json({ success: true });
  } catch (err) {
    console.error('[call-completed] Error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Priority/immediate call processing
app.post('/webhook/call-completed/immediate', async (req, res) => {
  try {
    const { contactId, callId } = req.body;
    console.log(`[call-completed/immediate] contactId=${contactId}`);

    // TODO: Same as call-completed but skip queue, process immediately

    res.json({ success: true });
  } catch (err) {
    console.error('[call-completed/immediate] Error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Re-qualify a lead (manual trigger or tag-based)
app.post('/webhook/requalify', async (req, res) => {
  try {
    const { contactId } = req.body;
    console.log(`[requalify] contactId=${contactId}`);

    // TODO: Re-run qualification logic on existing contact data

    res.json({ success: true });
  } catch (err) {
    console.error('[requalify] Error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Aircall-specific webhook
app.post('/webhook/aircall', async (req, res) => {
  try {
    const { event, data } = req.body;
    console.log(`[aircall] event=${event}`);

    // TODO: Map Aircall event to standard call-completed flow

    res.json({ success: true });
  } catch (err) {
    console.error('[aircall] Error:', err);
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => console.log(`[lead-call-qualifier] listening on :${PORT}`));
