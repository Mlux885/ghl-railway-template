const express = require('express');
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: false }));

// --- Config ---
const GHL_API_KEY = process.env.GHL_API_KEY;
const GHL_LOCATION_ID = process.env.GHL_LOCATION_ID;
const MONDAY_API_TOKEN = process.env.MONDAY_API_TOKEN;
const MESSAGE_GATE_URL = process.env.MESSAGE_GATE_URL;
const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;

const GHL_API = 'https://services.leadconnectorhq.com';
const MONDAY_API = 'https://api.monday.com/v2';

// --- Health ---
app.get('/health', (req, res) => res.json({ status: 'ok', service: 'customer-sms-updater' }));
app.get('/', (req, res) => res.json({ service: 'customer-sms-updater', version: '1.0.0' }));

// --- Orchestrator Liveness ---
app.all('/run', (req, res) => {
  res.json({ status: 'acknowledged' });
});

app.all('/webhook/heartbeat', (req, res) => {
  res.json({ status: 'alive', uptime: process.uptime() });
});

// --- Monday.com Status Change Webhook ---
// Monday sends a challenge on first registration, then POST payloads on status changes

app.post('/webhook/monday-status-change', async (req, res) => {
  // Monday.com webhook challenge (registration handshake)
  if (req.body?.challenge) {
    console.log('[webhook] Monday challenge received');
    return res.json({ challenge: req.body.challenge });
  }

  // Smoke test guard
  if (req.body?._smokeTest) {
    return res.json({ success: true, _smokeTest: true });
  }

  try {
    const event = req.body?.event;
    if (!event) {
      return res.status(400).json({ error: 'no event payload' });
    }

    const {
      pulseId: itemId,
      columnId,
      value: newValue,
      previousValue,
      pulseName: itemName,
      boardId,
    } = event;

    console.log(`[webhook] status change: item=${itemId} (${itemName}) column=${columnId} board=${boardId}`);

    // TODO: Filter to only the status columns you care about
    // e.g., if (columnId !== 'status') return res.json({ skipped: true });

    // Step 1: Parse the new status label
    const newStatus = parseStatusLabel(newValue);
    const prevStatus = parseStatusLabel(previousValue);

    if (!newStatus || newStatus === prevStatus) {
      console.log(`[webhook] no meaningful status change (${prevStatus} -> ${newStatus}) — skipping`);
      return res.json({ skipped: true, reason: 'no_change' });
    }

    console.log(`[webhook] status: "${prevStatus}" -> "${newStatus}" for ${itemName}`);

    // Step 2: Look up customer contact info from Monday item
    const customerInfo = await getCustomerInfoFromMondayItem(itemId);
    if (!customerInfo || !customerInfo.phone) {
      console.warn(`[webhook] no phone found for item ${itemId} — skipping SMS`);
      return res.json({ skipped: true, reason: 'no_phone' });
    }

    // Step 3: Generate customer-friendly SMS via AI
    const smsText = await generateStatusSMS(customerInfo, newStatus, prevStatus);
    if (!smsText) {
      console.warn(`[webhook] AI returned no SMS text — skipping`);
      return res.json({ skipped: true, reason: 'no_sms_generated' });
    }

    // Step 4: Send SMS through message-gate
    const sendResult = await sendViMessageGate(customerInfo, smsText);

    console.log(`[webhook] SMS result: ${JSON.stringify(sendResult)}`);
    res.json({ success: true, sent: sendResult?.sent, status: newStatus });
  } catch (err) {
    console.error('[webhook] Error:', err);
    res.status(500).json({ error: err.message });
  }
});

// --- Parse Monday Status Label ---

function parseStatusLabel(value) {
  if (!value) return null;

  // Monday sends status values as JSON or object with label
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return parsed?.label || parsed?.text || null;
    } catch {
      return value;
    }
  }
  return value?.label || value?.text || null;
}

// --- Monday.com: Get Customer Info from Item ---

async function getCustomerInfoFromMondayItem(itemId) {
  if (!MONDAY_API_TOKEN) {
    console.warn('[monday] MONDAY_API_TOKEN not set');
    return null;
  }

  try {
    // TODO: Update column IDs to match your board's phone/name/email columns
    const query = `query {
      items(ids: [${itemId}]) {
        id
        name
        column_values {
          id
          type
          text
          value
        }
      }
    }`;

    const resp = await fetch(MONDAY_API, {
      method: 'POST',
      headers: {
        'Authorization': MONDAY_API_TOKEN,
        'Content-Type': 'application/json',
        'API-Version': '2023-10',
      },
      body: JSON.stringify({ query }),
    });

    const data = await resp.json();
    const item = data.data?.items?.[0];
    if (!item) return null;

    // TODO: Map your actual column IDs for phone, name, email, vehicle, GHL contact ID
    const columns = {};
    for (const col of item.column_values) {
      columns[col.id] = col.text;
    }

    return {
      itemId: item.id,
      itemName: item.name,
      phone: columns.phone || columns.phone_1 || null,        // TODO: use your phone column ID
      email: columns.email || null,                            // TODO: use your email column ID
      contactId: columns.ghl_contact_id || null,               // TODO: use your GHL contact ID column
      vehicle: columns.text || columns.vehicle || null,        // TODO: use your vehicle column ID
      columns,
    };
  } catch (err) {
    console.error('[monday] fetch item error:', err);
    return null;
  }
}

// --- AI: Generate Customer-Friendly SMS ---

async function generateStatusSMS(customerInfo, newStatus, prevStatus) {
  if (!ANTHROPIC_API_KEY) {
    console.warn('[ai] ANTHROPIC_API_KEY not set — using template fallback');
    return `Hi ${customerInfo.itemName?.split(' — ')[0] || 'there'}! Your vehicle status has been updated to: ${newStatus}. Questions? Reply to this text or call us at (323) 800-1007.`;
  }

  try {
    // TODO: Customize the system prompt for your business tone/brand
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 256,
        system: [
          'You are a friendly SMS assistant for an auto body repair shop (MLUX Auto Body).',
          'Write a short, warm, professional SMS to a customer about their vehicle status update.',
          'Keep it under 160 characters if possible. No emojis. Include the shop phone (323) 800-1007 for questions.',
          'Do not reveal internal process details — keep it customer-friendly.',
        ].join(' '),
        messages: [
          {
            role: 'user',
            content: `Customer: ${customerInfo.itemName || 'Customer'}\nVehicle: ${customerInfo.vehicle || 'their vehicle'}\nPrevious status: ${prevStatus || 'unknown'}\nNew status: ${newStatus}\n\nWrite a brief SMS update for this customer.`,
          },
        ],
      }),
    });

    const data = await resp.json();
    const smsText = data.content?.[0]?.text;
    if (!smsText) {
      console.error('[ai] no text in response:', data);
      return null;
    }

    console.log(`[ai] generated SMS (${smsText.length} chars): ${smsText.substring(0, 80)}...`);
    return smsText;
  } catch (err) {
    console.error('[ai] generation error:', err);
    return null;
  }
}

// --- Message Gate: Send SMS ---

async function sendViMessageGate(customerInfo, smsText) {
  if (!MESSAGE_GATE_URL) {
    console.warn('[gate] MESSAGE_GATE_URL not set — cannot send SMS');
    return { sent: false, reason: 'no_gate_url' };
  }

  try {
    const resp = await fetch(`${MESSAGE_GATE_URL}/gate/check-and-send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contactId: customerInfo.contactId || customerInfo.itemId,
        workflowId: 'customer-sms-updater',
        message: smsText,
        phone: customerInfo.phone,
      }),
    });

    const data = await resp.json();
    return data;
  } catch (err) {
    console.error('[gate] send error:', err);
    return { sent: false, reason: err.message };
  }
}

// --- Server Start ---

app.listen(PORT, () => {
  console.log(`[customer-sms-updater] listening on :${PORT}`);
  console.log(`[customer-sms-updater] POST /webhook/monday-status-change for Monday webhooks`);
});
