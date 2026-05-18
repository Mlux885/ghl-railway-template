const express = require('express');
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: false }));

app.get('/health', (req, res) => res.json({ status: 'ok', service: 'call-intel' }));

// Twilio status callback — call completed, get transcript
app.post('/webhook/twilio-status', async (req, res) => {
  try {
    const { CallSid, CallStatus, From, To, CallDuration } = req.body;
    console.log(`[twilio-status] CallSid=${CallSid} status=${CallStatus} duration=${CallDuration}s`);

    if (CallStatus === 'completed' && parseInt(CallDuration) > 10) {
      // TODO: Fetch transcript from Twilio Voice Intelligence
      // TODO: Find GHL contact by phone number
      // TODO: Update GHL custom fields with call summary
      // TODO: Update Monday.com check-in log
      // TODO: If first-time caller, send welcome SMS via message-gate
    }

    res.sendStatus(200);
  } catch (err) {
    console.error('[twilio-status] Error:', err);
    res.sendStatus(200); // Always 200 for Twilio callbacks
  }
});

app.listen(PORT, () => console.log(`[call-intel] listening on :${PORT}`));
