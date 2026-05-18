const express = require('express');
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

app.get('/health', (req, res) => res.json({ status: 'ok', service: 'closeout-agent' }));

// Payment cleared — close out the job
app.post('/webhook', async (req, res) => {
  try {
    const { contactId, opportunityId, amount } = req.body;
    console.log(`[closeout] contactId=${contactId} amount=${amount}`);

    // TODO: Send close-out SMS to customer via message-gate
    // TODO: Update GHL opportunity → Won
    // TODO: Update Monday board item → Completed
    // TODO: Log to Supabase for reporting

    res.json({ success: true });
  } catch (err) {
    console.error('[closeout] Error:', err);
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => console.log(`[closeout-agent] listening on :${PORT}`));
