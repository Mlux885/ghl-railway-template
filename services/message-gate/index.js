const express = require('express');
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

// In-memory rate state (swap for Redis in production)
const contactState = new Map();

const DEFAULTS = {
  maxPerWorkflow: parseInt(process.env.MAX_PER_WORKFLOW || '5'),
  maxLifetime: parseInt(process.env.MAX_LIFETIME || '20'),
  windowMs: parseInt(process.env.WINDOW_MS || '7200000'), // 2 hours
};

function getState(contactId) {
  if (!contactState.has(contactId)) {
    contactState.set(contactId, { workflows: {}, total: 0, lastInbound: null });
  }
  return contactState.get(contactId);
}

// --- Health ---
app.get('/health', (req, res) => res.json({ status: 'ok', service: 'message-gate' }));

// --- Check limits and send if allowed ---
app.post('/gate/check-and-send', async (req, res) => {
  try {
    const { contactId, workflowId, message, phone } = req.body;
    if (!contactId || !message) {
      return res.status(400).json({ error: 'contactId and message required' });
    }

    const state = getState(contactId);
    const wfCount = state.workflows[workflowId] || 0;

    if (wfCount >= DEFAULTS.maxPerWorkflow) {
      console.log(`[gate] BLOCKED ${contactId} wf=${workflowId} (${wfCount}/${DEFAULTS.maxPerWorkflow})`);
      return res.json({ sent: false, reason: 'workflow_cap', count: wfCount });
    }
    if (state.total >= DEFAULTS.maxLifetime) {
      console.log(`[gate] BLOCKED ${contactId} lifetime (${state.total}/${DEFAULTS.maxLifetime})`);
      return res.json({ sent: false, reason: 'lifetime_cap', count: state.total });
    }

    // TODO: Call GHL API to send SMS
    // await ghlSendSms(contactId, phone, message);

    state.workflows[workflowId] = wfCount + 1;
    state.total += 1;
    console.log(`[gate] SENT ${contactId} wf=${workflowId} total=${state.total}`);
    res.json({ sent: true, count: state.total });
  } catch (err) {
    console.error('[gate/check-and-send] Error:', err);
    res.status(500).json({ error: err.message });
  }
});

// --- Record inbound (resets reply window) ---
app.post('/gate/record-inbound', async (req, res) => {
  try {
    const { contactId } = req.body;
    if (!contactId) return res.status(400).json({ error: 'contactId required' });

    const state = getState(contactId);
    state.lastInbound = Date.now();
    console.log(`[gate] INBOUND ${contactId}`);
    res.json({ recorded: true });
  } catch (err) {
    console.error('[gate/record-inbound] Error:', err);
    res.status(500).json({ error: err.message });
  }
});

// --- Check current caps ---
app.get('/gate/status/:contactId', (req, res) => {
  const state = getState(req.params.contactId);
  res.json({
    contactId: req.params.contactId,
    total: state.total,
    workflows: state.workflows,
    lastInbound: state.lastInbound,
    limits: DEFAULTS,
  });
});

app.listen(PORT, () => console.log(`[message-gate] listening on :${PORT}`));
