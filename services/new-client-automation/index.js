const express = require('express');
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: false }));

// --- Config ---
const POLL_INTERVAL_MS = parseInt(process.env.POLL_INTERVAL_MS || '60000'); // 1 minute
const GOOGLE_SHEET_ID = process.env.GOOGLE_SHEET_ID;
const GHL_API_KEY = process.env.GHL_API_KEY;
const GHL_LOCATION_ID = process.env.GHL_LOCATION_ID;
const MONDAY_API_TOKEN = process.env.MONDAY_API_TOKEN;
const SLACK_BOT_TOKEN = process.env.SLACK_BOT_TOKEN;
const SLACK_CHANNEL = process.env.SLACK_CHANNEL;

const GHL_API = 'https://services.leadconnectorhq.com';
const MONDAY_API = 'https://api.monday.com/v2';

// Track last processed row to avoid duplicates
let lastProcessedRow = 0;

// --- Health ---
app.get('/health', (req, res) => res.json({ status: 'ok', service: 'new-client-automation', lastProcessedRow }));
app.get('/', (req, res) => res.json({ service: 'new-client-automation', version: '1.0.0' }));

// --- Orchestrator Liveness ---
app.all('/run', (req, res) => {
  // Manual trigger — run one poll cycle immediately
  pollGoogleSheet().catch(err => console.error('[run] manual poll failed:', err));
  res.json({ status: 'acknowledged', message: 'poll triggered' });
});

app.all('/webhook/heartbeat', (req, res) => {
  res.json({ status: 'alive', uptime: process.uptime(), lastProcessedRow });
});

// --- Polling Loop ---

async function pollGoogleSheet() {
  if (!GOOGLE_SHEET_ID) {
    console.warn('[poll] GOOGLE_SHEET_ID not set — skipping');
    return;
  }

  try {
    console.log(`[poll] checking sheet ${GOOGLE_SHEET_ID} from row ${lastProcessedRow + 1}`);

    // TODO: Authenticate with Google using OAuth2 refresh token
    // const auth = await getGoogleAuth();

    // TODO: Read rows from Google Sheet starting after lastProcessedRow
    // const rows = await readSheetRows(auth, GOOGLE_SHEET_ID, lastProcessedRow + 1);
    const rows = []; // placeholder

    for (const row of rows) {
      // Smoke test guard — skip synthetic test payloads
      if (row._smokeTest) continue;

      try {
        console.log(`[poll] processing new client: ${row.name || 'unknown'}`);

        // Step 1: Create GHL Contact
        const ghlContact = await createGHLContact(row);

        // Step 2: Create Monday.com board items (multiple boards)
        await createMondayItems(row, ghlContact);

        // Step 3: Send Slack notification
        await sendSlackNotification(row, ghlContact);

        lastProcessedRow = row.rowIndex || lastProcessedRow + 1;
        console.log(`[poll] completed client intake for: ${row.name}`);
      } catch (err) {
        console.error(`[poll] failed to process row:`, err);
        // Continue processing remaining rows — don't let one failure block the batch
      }
    }
  } catch (err) {
    console.error('[poll] sheet read failed:', err);
  }
}

// --- GHL Contact Creation ---

async function createGHLContact(row) {
  if (!GHL_API_KEY || !GHL_LOCATION_ID) {
    console.warn('[ghl] GHL_API_KEY or GHL_LOCATION_ID not set — skipping');
    return null;
  }

  // TODO: Map sheet columns to GHL contact fields
  const contactPayload = {
    locationId: GHL_LOCATION_ID,
    firstName: row.firstName || '',
    lastName: row.lastName || '',
    phone: row.phone || '',
    email: row.email || '',
    // TODO: Add custom fields mapping (vehicle info, insurance, claim number, etc.)
    tags: ['new-client', 'intake-automation'],
  };

  try {
    const resp = await fetch(`${GHL_API}/contacts/`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${GHL_API_KEY}`,
        'Content-Type': 'application/json',
        'Version': '2021-07-28',
      },
      body: JSON.stringify(contactPayload),
    });

    const data = await resp.json();
    if (!data.contact?.id) {
      console.error('[ghl] contact creation failed:', data);
      return null;
    }

    console.log(`[ghl] created contact ${data.contact.id} for ${row.firstName} ${row.lastName}`);
    return data.contact;
  } catch (err) {
    console.error('[ghl] contact creation error:', err);
    return null;
  }
}

// --- Monday.com Board Item Creation ---

async function createMondayItems(row, ghlContact) {
  if (!MONDAY_API_TOKEN) {
    console.warn('[monday] MONDAY_API_TOKEN not set — skipping');
    return;
  }

  // TODO: Define target board IDs from env or config
  // Example boards: Deals Part 1 (intake), Deals Part 2 (production), Finance
  const boards = [
    { id: process.env.MONDAY_INTAKE_BOARD_ID, name: 'Intake' },
    { id: process.env.MONDAY_PRODUCTION_BOARD_ID, name: 'Production' },
    { id: process.env.MONDAY_FINANCE_BOARD_ID, name: 'Finance' },
  ].filter(b => b.id);

  for (const board of boards) {
    try {
      // TODO: Map row data to Monday column values
      const columnValues = JSON.stringify({
        // status: { label: 'New' },
        // text: row.phone,
        // date: { date: new Date().toISOString().split('T')[0] },
      });

      const itemName = `${row.firstName || ''} ${row.lastName || ''} — ${row.vehicle || 'New Client'}`.trim();

      const mutation = `mutation {
        create_item(
          board_id: ${board.id},
          item_name: "${itemName.replace(/"/g, '\\"')}",
          column_values: "${columnValues.replace(/"/g, '\\"')}"
        ) { id }
      }`;

      const resp = await fetch(MONDAY_API, {
        method: 'POST',
        headers: {
          'Authorization': MONDAY_API_TOKEN,
          'Content-Type': 'application/json',
          'API-Version': '2023-10',
        },
        body: JSON.stringify({ query: mutation }),
      });

      const data = await resp.json();
      if (data.errors) {
        console.error(`[monday] error creating item on ${board.name}:`, data.errors);
      } else {
        console.log(`[monday] created item ${data.data?.create_item?.id} on ${board.name}`);
      }
    } catch (err) {
      console.error(`[monday] failed to create item on ${board.name}:`, err);
    }
  }
}

// --- Slack Notification ---

async function sendSlackNotification(row, ghlContact) {
  if (!SLACK_BOT_TOKEN || !SLACK_CHANNEL) {
    console.warn('[slack] SLACK_BOT_TOKEN or SLACK_CHANNEL not set — skipping');
    return;
  }

  const clientName = `${row.firstName || ''} ${row.lastName || ''}`.trim() || 'Unknown';
  const ghlLink = ghlContact?.id
    ? `https://app.gohighlevel.com/contacts/detail/${ghlContact.id}`
    : 'N/A';

  const blocks = [
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*New Client Intake* :car:\n*Name:* ${clientName}\n*Phone:* ${row.phone || 'N/A'}\n*Email:* ${row.email || 'N/A'}\n*Vehicle:* ${row.vehicle || 'N/A'}\n*GHL:* ${ghlLink}`,
      },
    },
  ];

  try {
    const resp = await fetch('https://slack.com/api/chat.postMessage', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${SLACK_BOT_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        channel: SLACK_CHANNEL,
        text: `New client intake: ${clientName}`,
        blocks,
      }),
    });

    const data = await resp.json();
    if (!data.ok) {
      console.error('[slack] notification failed:', data.error);
    } else {
      console.log(`[slack] notified ${SLACK_CHANNEL} about ${clientName}`);
    }
  } catch (err) {
    console.error('[slack] notification error:', err);
  }
}

// --- Start Polling ---

let pollTimer = null;

function startPolling() {
  console.log(`[poll] starting polling loop every ${POLL_INTERVAL_MS}ms`);
  // Run once immediately on startup
  pollGoogleSheet().catch(err => console.error('[poll] initial poll failed:', err));

  pollTimer = setInterval(() => {
    pollGoogleSheet().catch(err => console.error('[poll] poll cycle failed:', err));
  }, POLL_INTERVAL_MS);
}

// --- Server Start ---

app.listen(PORT, () => {
  console.log(`[new-client-automation] listening on :${PORT}`);
  startPolling();
});
