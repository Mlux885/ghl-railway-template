const express = require('express');
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

app.get('/health', (req, res) => res.json({ status: 'ok', service: 'appointment-tracker' }));
app.get('/', (req, res) => res.json({ service: 'appointment-tracker', version: '1.0.0' }));
app.all('/run', (req, res) => res.json({ status: 'acknowledged' }));
app.all('/webhook/heartbeat', (req, res) => res.json({ status: 'alive', uptime: process.uptime() }));

// Appointment status changed in GHL
app.post('/webhook/appointment', async (req, res) => {
  try {
    const { contactId, appointmentId, status, calendarId } = req.body;
    console.log(`[appointment] contactId=${contactId} status=${status}`);

    // TODO: If status === 'no_show', post Slack alert with action buttons
    // TODO: If status === 'showed', trigger post-appointment flow
    // TODO: Update Monday.com board item if exists

    res.json({ success: true });
  } catch (err) {
    console.error('[appointment] Error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Slack interactive button handler (approve reschedule, mark lost, etc.)
app.post('/slack/interactions', async (req, res) => {
  try {
    const payload = JSON.parse(req.body.payload || '{}');
    const action = payload.actions?.[0];
    console.log(`[slack/interactions] action=${action?.action_id}`);

    // TODO: Handle button actions (reschedule, mark no-show, mark lost)
    // TODO: Update GHL opportunity accordingly

    res.json({ ok: true });
  } catch (err) {
    console.error('[slack/interactions] Error:', err);
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => console.log(`[appointment-tracker] listening on :${PORT}`));
