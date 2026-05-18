const express = require('express');
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

app.get('/health', (req, res) => res.json({ status: 'ok', service: 'monday-sync' }));
app.get('/', (req, res) => res.json({ service: 'monday-sync', version: '1.0.0' }));

// Call completed — sync to Monday board
app.post('/webhook/call-complete', async (req, res) => {
  try {
    const { contactId, callId, notes } = req.body;
    console.log(`[call-complete] contactId=${contactId}`);

    // TODO: Find Monday item by contact name/phone/claim number
    // TODO: Update Monday "Last Contact" column
    // TODO: Add call notes as Monday update

    res.json({ success: true });
  } catch (err) {
    console.error('[call-complete] Error:', err);
    res.status(500).json({ error: err.message });
  }
});

// GHL note created — sync to Monday
app.post('/webhook/ghl-note', async (req, res) => {
  try {
    const { contactId, note, userId } = req.body;
    console.log(`[ghl-note] contactId=${contactId}`);

    // TODO: Find Monday item by contact
    // TODO: Post note as Monday update

    res.json({ success: true });
  } catch (err) {
    console.error('[ghl-note] Error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Vehicle stage change — update Monday board
app.post('/webhook/vehicle-move', async (req, res) => {
  try {
    const { contactId, fromStage, toStage, opportunityId } = req.body;
    console.log(`[vehicle-move] contactId=${contactId} ${fromStage} → ${toStage}`);

    // TODO: Find Monday item
    // TODO: Update status column to match new stage
    // TODO: Update timeline if entering/leaving a timed stage

    res.json({ success: true });
  } catch (err) {
    console.error('[vehicle-move] Error:', err);
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => console.log(`[monday-sync] listening on :${PORT}`));
