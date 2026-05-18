const express = require('express');
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

app.get('/health', (req, res) => res.json({ status: 'ok', service: 'lead-engager' }));
app.get('/', (req, res) => res.json({ service: 'lead-engager', version: '1.0.0' }));
app.all('/run', (req, res) => res.json({ status: 'acknowledged' }));
app.all('/webhook/heartbeat', (req, res) => res.json({ status: 'alive', uptime: process.uptime() }));

// New inbound SMS from a lead
app.post('/webhook/inbound-message', async (req, res) => {
  try {
    const { contactId, message, conversationId } = req.body;
    console.log(`[inbound-message] contactId=${contactId}`);

    // TODO: Check if contact is in first-2-hour window
    // TODO: Generate AI response via Claude/GPT
    // TODO: Send via message-gate (POST MESSAGE_GATE_URL/gate/check-and-send)

    res.json({ success: true });
  } catch (err) {
    console.error('[inbound-message] Error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Missed call from a lead
app.post('/webhook/missed-call', async (req, res) => {
  try {
    const { contactId, phone } = req.body;
    console.log(`[missed-call] contactId=${contactId}`);

    // TODO: Send "sorry we missed your call" SMS via message-gate
    // TODO: Create task in GHL for callback

    res.json({ success: true });
  } catch (err) {
    console.error('[missed-call] Error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Gated SMS send (other services request SMS through this)
app.post('/webhook/send-gated-sms', async (req, res) => {
  try {
    const { contactId, message, workflowId } = req.body;
    console.log(`[send-gated-sms] contactId=${contactId} wf=${workflowId}`);

    // TODO: Forward to message-gate for rate limiting
    // const gateResult = await fetch(MESSAGE_GATE_URL + '/gate/check-and-send', { ... })

    res.json({ success: true });
  } catch (err) {
    console.error('[send-gated-sms] Error:', err);
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => console.log(`[lead-engager] listening on :${PORT}`));
