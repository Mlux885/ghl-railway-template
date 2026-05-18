const express = require('express');
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

app.get('/health', (req, res) => res.json({ status: 'ok', service: 'response-tracker' }));

// Outbound message sent — add "awaiting-reply" tag
app.post('/webhook/outbound', async (req, res) => {
  try {
    const { contactId } = req.body;
    console.log(`[outbound] contactId=${contactId} — adding awaiting-reply tag`);

    // TODO: GHL API — add tag "status:awaiting-reply" to contact

    res.json({ success: true });
  } catch (err) {
    console.error('[outbound] Error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Inbound message received — remove "awaiting-reply" tag
app.post('/webhook/inbound', async (req, res) => {
  try {
    const { contactId } = req.body;
    console.log(`[inbound] contactId=${contactId} — removing awaiting-reply tag`);

    // TODO: GHL API — remove tag "status:awaiting-reply" from contact
    // TODO: Notify message-gate of inbound (POST MESSAGE_GATE_URL/gate/record-inbound)

    res.json({ success: true });
  } catch (err) {
    console.error('[inbound] Error:', err);
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => console.log(`[response-tracker] listening on :${PORT}`));
