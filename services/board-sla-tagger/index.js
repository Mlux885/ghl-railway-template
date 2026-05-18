const express = require('express');
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: false }));

// --- Config ---
const MONDAY_API_TOKEN = process.env.MONDAY_API_TOKEN;
const MONDAY_BOARD_ID = process.env.MONDAY_BOARD_ID;
const SLACK_BOT_TOKEN = process.env.SLACK_BOT_TOKEN;
const SLACK_CHANNEL = process.env.SLACK_CHANNEL;
const SLA_THRESHOLD_DAYS = parseInt(process.env.SLA_THRESHOLD_DAYS || '3');

const MONDAY_API = 'https://api.monday.com/v2';

// --- Health ---
app.get('/health', (req, res) => res.json({ status: 'ok', service: 'board-sla-tagger' }));
app.get('/', (req, res) => res.json({ service: 'board-sla-tagger', version: '1.0.0' }));

// --- Orchestrator Liveness ---
app.all('/webhook/heartbeat', (req, res) => {
  res.json({ status: 'alive', uptime: process.uptime() });
});

// --- Cron Trigger: /run ---
// Called by external cron (Railway cron, Make, or monitoring service)
app.all('/run', async (req, res) => {
  // Smoke test guard
  if (req.body?._smokeTest) {
    return res.json({ success: true, _smokeTest: true });
  }

  try {
    console.log(`[run] starting SLA scan for board ${MONDAY_BOARD_ID}`);
    const result = await scanBoardForSLABreaches();
    console.log(`[run] scan complete: ${result.violations.length} violations found`);
    res.json({ success: true, ...result });
  } catch (err) {
    console.error('[run] SLA scan failed:', err);
    res.status(500).json({ error: err.message });
  }
});

// --- Core: Board SLA Scan ---

async function scanBoardForSLABreaches() {
  if (!MONDAY_API_TOKEN || !MONDAY_BOARD_ID) {
    console.warn('[scan] MONDAY_API_TOKEN or MONDAY_BOARD_ID not set');
    return { violations: [], skipped: true };
  }

  const violations = [];
  let cursor = null;
  let totalItems = 0;

  // Paginate through all board items
  do {
    const items = await fetchBoardItems(cursor);
    if (!items) break;

    cursor = items.cursor;

    for (const item of items.items) {
      totalItems++;
      const breach = checkItemForSLABreach(item);
      if (breach) {
        violations.push(breach);

        // Tag the item with SLA violation
        await tagItemWithSLAViolation(item.id, breach);
      }
    }
  } while (cursor);

  // Send Slack summary if there are violations
  if (violations.length > 0) {
    await sendSlackSLASummary(violations, totalItems);
  }

  return {
    totalItems,
    violations,
    threshold: SLA_THRESHOLD_DAYS,
    scannedAt: new Date().toISOString(),
  };
}

// --- Monday.com: Fetch Board Items (paginated) ---

async function fetchBoardItems(cursor) {
  // TODO: Customize the column IDs below to match your board's date columns
  // Common date columns: "date" (received date), "date4" (expected completion), "status"
  const query = cursor
    ? `query { next_items_page(cursor: "${cursor}", limit: 50) { cursor items { id name column_values { id type text value } } } }`
    : `query { boards(ids: [${MONDAY_BOARD_ID}]) { items_page(limit: 50) { cursor items { id name column_values { id type text value } } } } }`;

  try {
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
    if (data.errors) {
      console.error('[monday] query error:', data.errors);
      return null;
    }

    if (cursor) {
      return data.data?.next_items_page;
    }
    return data.data?.boards?.[0]?.items_page;
  } catch (err) {
    console.error('[monday] fetch error:', err);
    return null;
  }
}

// --- SLA Breach Detection ---

function checkItemForSLABreach(item) {
  const now = new Date();

  // TODO: Replace these column IDs with your actual board column IDs
  // Find date columns that indicate when work started or was received
  const dateColumns = item.column_values.filter(
    col => col.type === 'date' && col.text
  );

  for (const col of dateColumns) {
    try {
      const dateValue = new Date(col.text);
      if (isNaN(dateValue.getTime())) continue;

      const daysSince = Math.floor((now - dateValue) / (1000 * 60 * 60 * 24));

      if (daysSince > SLA_THRESHOLD_DAYS) {
        // TODO: Add logic to check if item is in an "active" status
        // (skip items already marked complete, delivered, etc.)

        return {
          itemId: item.id,
          itemName: item.name,
          columnId: col.id,
          columnText: col.text,
          daysSince,
          threshold: SLA_THRESHOLD_DAYS,
          delayDays: daysSince - SLA_THRESHOLD_DAYS,
        };
      }
    } catch (err) {
      // Skip unparseable dates
    }
  }

  return null;
}

// --- Monday.com: Tag Item with SLA Violation ---

async function tagItemWithSLAViolation(itemId, breach) {
  if (!MONDAY_API_TOKEN) return;

  try {
    // TODO: Replace with your actual status column ID for SLA tagging
    // Option 1: Update a status column to "SLA Breach"
    // Option 2: Add a text update with delay reason + expected date

    const updateBody = [
      `SLA BREACH: ${breach.delayDays} day(s) past ${breach.threshold}-day threshold.`,
      `Date column: ${breach.columnId} = ${breach.columnText}`,
      `Days since: ${breach.daysSince}`,
      // TODO: Add expected completion date calculation
      // TODO: Add delay reason (requires input or AI classification)
    ].join('\n');

    const mutation = `mutation {
      create_update(
        item_id: ${itemId},
        body: "${updateBody.replace(/"/g, '\\"').replace(/\n/g, '\\n')}"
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
      console.error(`[monday] failed to tag item ${itemId}:`, data.errors);
    } else {
      console.log(`[monday] tagged item ${itemId} (${breach.itemName}) with SLA violation`);
    }
  } catch (err) {
    console.error(`[monday] tag error for item ${itemId}:`, err);
  }
}

// --- Slack: SLA Summary ---

async function sendSlackSLASummary(violations, totalItems) {
  if (!SLACK_BOT_TOKEN || !SLACK_CHANNEL) {
    console.warn('[slack] SLACK_BOT_TOKEN or SLACK_CHANNEL not set — skipping');
    return;
  }

  const violationLines = violations
    .slice(0, 20) // Cap at 20 to avoid Slack message limits
    .map(v => `- *${v.itemName}* — ${v.daysSince} days (${v.delayDays}d over SLA)`)
    .join('\n');

  const text = [
    `:warning: *SLA Scan Results* — ${new Date().toLocaleDateString()}`,
    `*${violations.length}* of *${totalItems}* items exceed ${SLA_THRESHOLD_DAYS}-day SLA`,
    '',
    violationLines,
    violations.length > 20 ? `\n_...and ${violations.length - 20} more_` : '',
  ].join('\n');

  try {
    const resp = await fetch('https://slack.com/api/chat.postMessage', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${SLACK_BOT_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        channel: SLACK_CHANNEL,
        text,
      }),
    });

    const data = await resp.json();
    if (!data.ok) {
      console.error('[slack] notification failed:', data.error);
    } else {
      console.log(`[slack] sent SLA summary to ${SLACK_CHANNEL}`);
    }
  } catch (err) {
    console.error('[slack] notification error:', err);
  }
}

// --- Server Start ---

app.listen(PORT, () => {
  console.log(`[board-sla-tagger] listening on :${PORT}`);
  console.log(`[board-sla-tagger] POST /run to trigger SLA scan`);
  console.log(`[board-sla-tagger] SLA threshold: ${SLA_THRESHOLD_DAYS} days`);
});
