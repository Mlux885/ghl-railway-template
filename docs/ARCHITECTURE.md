# Railway + GHL Webhook Architecture — Reusable Template

> **Source**: Extracted from MLUX Auto Body production system (30+ Railway services, 117 GHL workflows).
> **Last verified**: 2026-05-17
> **Purpose**: Blueprint for duplicating this architecture for another collision repair business (or any service business using GHL + Railway).

---

## Table of Contents

1. [Architecture Overview](#1-architecture-overview)
2. [Service Categories](#2-service-categories)
3. [Webhook Registry](#3-webhook-registry)
4. [Service Templates](#4-service-templates)
5. [Railway Config Templates](#5-railway-config-templates)
6. [GHL Workflow → Railway Mapping](#6-ghl-workflow--railway-mapping)
7. [Known Conflicts & Guardrails](#7-known-conflicts--guardrails)
8. [Duplication Checklist](#8-duplication-checklist)

---

## 1. Architecture Overview

```
┌─────────────────┐     webhooks      ┌──────────────────┐     API calls     ┌──────────────┐
│   GoHighLevel    │ ──────POST──────► │  Railway Services │ ──────────────►  │  Monday.com  │
│   (CRM + SMS)    │ ◄──── API ─────── │  (Node/Express)   │ ──────────────►  │  QuickBooks  │
└─────────────────┘                    └──────────────────┘                   │  Slack       │
        │                                      │                              │  Supabase    │
        │                                      │                              │  Gmail       │
   GHL Workflows                          WebSocket                           └──────────────┘
   trigger on:                                 │
   - contact.create                    ┌───────┴────────┐
   - opportunity.stageChange           │  Twilio/Aircall │
   - appointment.status                │  (Voice/SMS)    │
   - inbound message                   └────────────────┘
   - tag added/removed
   - custom field changed
```

**Flow**: GHL Workflow → fires webhook POST → Railway service processes → writes back to GHL/Monday/Slack/QB

---

## 2. Service Categories

### A. Lead Intake & Qualification (first 0–2 hours)

| Service | What It Does | Webhooks |
|---------|-------------|----------|
| **lead-engager** | First-touch SMS engagement for new leads. Handles inbound messages, missed calls, gated SMS. | `/webhook/inbound-message`, `/webhook/missed-call`, `/webhook/send-gated-sms` |
| **lead-call-qualifier** | Analyzes first sales calls, qualifies leads, manages opportunities. Aircall integration. | `/webhook/call-completed`, `/webhook/call-completed/immediate`, `/webhook/requalify`, `/webhook/aircall` |
| **call-source-tagger** | Tags GHL contacts with call source after call completes. Lightweight. | `/webhook/call-complete` |

### B. Estimate & Sales Pipeline

| Service | What It Does | Webhooks |
|---------|-------------|----------|
| **estimate-agent** | AI-generates repair estimates from GHL conversations + photos. Large codebase. | `/webhook`, `/webhook/call-assign`, `/webhook/estimate-request` |
| **appointment-tracker** | Tracks no-shows, sends Slack alerts with action buttons. | `/webhook/appointment`, `/slack/interactions` |
| **outbound-scorer** | Increments outbound score on contacts when messages sent. | _(GHL-native, no Railway)_ |

### C. Message & Communication Layer

| Service | What It Does | Endpoints |
|---------|-------------|-----------|
| **message-gate** | Universal SMS throttle. Single chokepoint for all automated SMS. Per-workflow caps + lifetime limits. | `/gate/check-and-send`, `/gate/record-inbound`, `/gate/status/:contactId` |
| **response-tracker** | Adds/removes `status:awaiting-reply` tags on outbound/inbound message cycles. | `/webhook/outbound`, `/webhook/inbound` |
| **conversation-monitor** | Monitors GHL conversations, reports to Slack + Command Center. | _(polling-based)_ |
| **status-composer** | Drafts proactive customer status SMS from Monday data, routes to team for review. Does NOT auto-send. | _(cron/polling)_ |
| **customer-sms-updater** | Sends customer update SMS based on Monday board status changes. | _(event-driven from Monday)_ |

### D. Operations & Sync

| Service | What It Does | Webhooks |
|---------|-------------|----------|
| **monday-sync** | Replaces 4 broken Make scenarios. GHL ↔ Monday bidirectional sync. | `/webhook/call-complete`, `/webhook/ghl-note`, `/webhook/vehicle-move` |
| **new-client-automation** | Intake pipeline: polls Google Sheets → creates items in GHL + Monday (5 boards) + Slack. | _(polling Google Sheets)_ |
| **board-sla-tagger** | Daily Monday board scan. Adds delay reasons + expected dates. Reports to Slack. | _(cron)_ |
| **closeout-agent** | Fires on Finance board "Payment Cleared" → GHL SMS + Opp Won + Monday update + Supabase log. | `/webhook` |

### E. Insurance & Adjuster Communication

| Service | What It Does | Webhooks |
|---------|-------------|----------|
| **adjuster-followup-draft** | Auto-emails adjusters: Day 0 inspection scheduling + 48h follow-ups. Claude Opus + Gmail. | `/webhook/manual-trigger` |
| **supplement-auto-draft** | Scans Deals P1 for teardown items, drafts supplement line items via Claude, posts to Monday + Telegram. | _(cron/polling)_ |
| **claim-comms-sync** | Syncs all Gmail + GHL + Twilio comms to Monday items by claim number. | _(not yet deployed)_ |

### F. Voice & Call Intelligence

| Service | What It Does | Webhooks |
|---------|-------------|----------|
| **call-intel** | Twilio transcripts, GHL field updates, Monday check-in logging, first-caller SMS. ElevenLabs integration. | `/webhook/twilio-status` (×4 endpoints) |
| **voice-bridge** | WebSocket bridge: Twilio → Claude Sonnet (ConversationRelay) or GPT Realtime (Media Streams). | `ws://host/twilio`, `ws://host/twilio-realtime` |
| **call-analyzer** | Aircall call analysis + qualification monitoring. Reports to Slack. | _(polling Aircall API)_ |
| **aircall-agent** | Full Aircall webhook handler: call analysis, smart routing, SMS, batch analysis, daily/weekly summaries. | `/webhook/call-completed`, `/webhook/aircall`, `/aircall/smart-route`, `/webhook/send-sms`, `/webhook/prepare-transfer`, `/summary/daily`, `/summary/weekly`, `/safety-net` |

### G. Finance & Accounting

| Service | What It Does | Webhooks |
|---------|-------------|----------|
| **qb-reconciler** | QuickBooks ↔ Monday Finance ↔ Supabase reconciliation. 4 sync loops + photo intake. | `/run`, `/webhook/heartbeat`, `/webhook/check-photo`, `/webhook/monday-finance-change` |
| **qb-daily-categorizer** | Daily QB transaction categorization (Python, cron-only). | _(Railway cron: `0 6 * * *`)_ |

### H. Marketing & SEO

| Service | What It Does | Webhooks |
|---------|-------------|----------|
| **gmail-estimate-agent** | Gmail adjuster agent with Slack approvals. Extracts estimates, writes to Monday. Polling-based. | `/health` (health only, polling-based) |
| **backlink-blog-writer** | Automated blog writing for SEO backlinks. | _(cron)_ |
| **seo-scout** | SEO monitoring and reporting. | _(cron)_ |
| **lsa-tracker** | Google Local Services Ads tracker. Scrapes LSA, writes to Google Sheets. | _(cron)_ |

### I. Infrastructure & Orchestration

| Service | What It Does | Endpoints |
|---------|-------------|-----------|
| **agent-bridge** | MCP bridge for Claude Code ↔ Railway agents. Auth middleware, SSE, persistent volume. | `/mcp`, `/mcp/sse`, `/mcp/messages`, `/api/status` |

### J. Monitoring (Healthchecks.io)

| Service | What It Does | Endpoints |
|---------|-------------|-----------|
| **monitoring** | 6 Healthchecks.io checks — message-gate capacity, webhook delivery, pipeline heartbeat, cross-service correlation, GHL workflow errors, Monday write conflicts. | `/check/*`, `/run-all` |

---

## 3. Webhook Registry (All Endpoints)

### Lead Lifecycle
```
POST /webhook/inbound-message       → lead-engager      (new SMS from lead)
POST /webhook/missed-call            → lead-engager      (missed call event)
POST /webhook/send-gated-sms         → lead-engager      (gated outbound SMS)
POST /webhook/call-completed         → lead-call-qualifier (call finished)
POST /webhook/call-completed/immediate → lead-call-qualifier (priority call)
POST /webhook/requalify              → lead-call-qualifier (re-score lead)
POST /webhook/aircall                → lead-call-qualifier (Aircall event)
POST /webhook/call-complete          → call-source-tagger (tag source)
```

### Estimate & Appointment
```
POST /webhook                        → estimate-agent    (main estimate trigger)
POST /webhook/call-assign            → estimate-agent    (assign call to estimator)
POST /webhook/estimate-request       → estimate-agent    (explicit estimate request)
POST /webhook/appointment            → appointment-tracker (appointment event)
POST /slack/interactions             → appointment-tracker (Slack button clicks)
```

### Operations & Sync
```
POST /webhook/call-complete          → monday-sync       (sync call to Monday)
POST /webhook/ghl-note               → monday-sync       (sync GHL note to Monday)
POST /webhook/vehicle-move           → monday-sync       (vehicle stage change)
POST /webhook                        → closeout-agent    (payment cleared)
POST /webhook/manual-trigger         → adjuster-followup (manual adjuster email)
```

### Message Tracking
```
POST /webhook/outbound               → response-tracker  (outbound msg sent)
POST /webhook/inbound                → response-tracker  (inbound msg received)
POST /gate/check-and-send            → message-gate      (check limits → send)
POST /gate/record-inbound            → message-gate      (log inbound for caps)
GET  /gate/status/:contactId         → message-gate      (check current caps)
```

### Finance
```
POST /run                            → qb-reconciler     (trigger reconciliation)
POST /webhook/heartbeat              → qb-reconciler     (Paperclip liveness)
POST /webhook/check-photo            → qb-reconciler     (photo-based check intake)
POST /webhook/monday-finance-change  → qb-reconciler     (Monday finance board change)
```

### Voice/Twilio
```
POST /webhook/twilio-status          → call-intel        (Twilio status callback ×4)
WS   /twilio                         → voice-bridge      (ConversationRelay)
WS   /twilio-realtime                → voice-bridge      (Media Streams)
```

### Aircall (Full Agent)
```
POST /webhook/call-completed         → aircall-agent     (call done)
POST /webhook/aircall                → aircall-agent     (generic Aircall event)
POST /aircall/smart-route            → aircall-agent     (smart call routing)
POST /webhook/send-sms               → aircall-agent     (send SMS via GHL)
POST /webhook/prepare-transfer       → aircall-agent     (prep call transfer)
GET  /webhook/transfer-context       → aircall-agent     (get transfer context)
POST /webhook/ringcentral-missed     → aircall-agent     (RC missed call)
POST /analyze/batch                  → aircall-agent     (batch call analysis)
ALL  /summary/daily                  → aircall-agent     (daily summary)
ALL  /summary/weekly                 → aircall-agent     (weekly summary)
ALL  /safety-net                     → aircall-agent     (catch unhandled calls)
```

---

## 4. Service Templates

### Template A: Webhook Service (most common)

```javascript
// Standard Railway webhook service pattern
const express = require('express');
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: false }));

// --- Health ---
app.get('/health', (req, res) => res.json({ status: 'ok', service: 'SERVICE_NAME' }));
app.get('/', (req, res) => res.json({ service: 'SERVICE_NAME', version: '1.0.0' }));

// --- Liveness (for orchestrators like Paperclip) ---
app.all('/run', (req, res) => {
  // Trigger manual run if needed
  res.json({ status: 'acknowledged' });
});

app.all('/webhook/heartbeat', (req, res) => {
  res.json({ status: 'alive', uptime: process.uptime() });
});

// --- Business Webhooks ---
app.post('/webhook/EVENT_NAME', async (req, res) => {
  try {
    const { contactId, type } = req.body;
    // ... business logic ...
    res.json({ success: true });
  } catch (err) {
    console.error(`[webhook/EVENT_NAME] Error:`, err);
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => console.log(`[SERVICE_NAME] listening on :${PORT}`));
```

### Template B: Cron Service (no webhooks)

```javascript
// Railway cron-only service — no HTTP server needed if Railway cron triggers it
const dotenv = require('dotenv');
dotenv.config();

async function main() {
  console.log(`[SERVICE_NAME] Starting run at ${new Date().toISOString()}`);
  // ... business logic ...
  console.log(`[SERVICE_NAME] Run complete`);
  process.exit(0);
}

main().catch(err => {
  console.error(`[SERVICE_NAME] Fatal:`, err);
  process.exit(1);
});
```

### Template C: WebSocket Service (voice/realtime)

```javascript
import http from 'node:http';
import { WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT || 8080);

const server = http.createServer((req, res) => {
  if (req.url === '/healthz' || req.url === '/') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, service: 'SERVICE_NAME' }));
    return;
  }
  res.writeHead(404);
  res.end('not found');
});

const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (req, socket, head) => {
  if (req.url === '/ws') {
    wss.handleUpgrade(req, socket, head, (ws) => {
      // ... session logic ...
    });
  } else {
    socket.destroy();
  }
});

server.listen(PORT, () => console.log(`[SERVICE_NAME] :${PORT}`));
```

### Template D: Polling Service (Gmail/Sheets/API)

```javascript
const express = require('express');
const app = express();
const PORT = process.env.PORT || 3000;
let pollInterval = null;

async function poll() {
  // ... fetch from Gmail/Sheets/API, process, write results ...
}

// Health endpoint (required for Railway + monitoring)
app.get('/health', (req, res) => {
  res.json({ status: 'ok', polling: pollInterval !== null });
});

// Start
const POLL_MS = parseInt(process.env.POLL_INTERVAL_MS || '30000');
poll(); // initial
pollInterval = setInterval(poll, POLL_MS);
app.listen(PORT);
```

---

## 5. Railway Config Templates

### Webhook Service (Dockerfile)
```toml
# railway.toml
[build]
builder = "DOCKERFILE"
dockerfilePath = "Dockerfile"

[deploy]
startCommand = "node index.js"
healthcheckPath = "/health"
healthcheckTimeout = 30
restartPolicyType = "ON_FAILURE"
restartPolicyMaxRetries = 10
```

### Webhook Service (Nixpacks — auto-detect)
```json
{
  "$schema": "https://railway.com/railway.schema.json",
  "build": { "builder": "NIXPACKS" },
  "deploy": {
    "startCommand": "node index.js",
    "healthcheckPath": "/health",
    "healthcheckTimeout": 30,
    "restartPolicyType": "ON_FAILURE",
    "restartPolicyMaxRetries": 10
  }
}
```

### Cron-Only Service
```toml
# railway.toml
[build]
builder = "DOCKERFILE"
dockerfilePath = "Dockerfile"

[deploy]
cronSchedule = "0 6 * * *"
```

### Service with Persistent Volume
```toml
# railway.toml
[build]
builder = "DOCKERFILE"
dockerfilePath = "./Dockerfile"

[deploy]
startCommand = "node src/index.js"
healthcheckPath = "/health"
healthcheckTimeout = 30
restartPolicyType = "ON_FAILURE"
restartPolicyMaxRetries = 3

[[volumes]]
mountPath = "/app/data"
```

### Standard Dockerfile
```dockerfile
FROM node:20-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --production
COPY . .
EXPOSE 3000
CMD ["node", "index.js"]
```

---

## 6. GHL Workflow → Railway Mapping

GHL workflows are organized in numbered folders. Each workflow fires a webhook POST to a Railway service URL.

### GHL Workflow Folder Structure
```
00 — SYSTEM & INFRASTRUCTURE     (tagging, routing, dedup)
01 — LEAD INTAKE & ROUTING       (new lead → engager, qualifier)
02 — ESTIMATE & SALES            (estimate requests → estimate-agent)
03 — APPOINTMENTS                (appointment events → tracker)
04 — IN-SHOP / REPAIRS           (vehicle moves → monday-sync)
05 — COMMUNICATION               (messages → response-tracker, message-gate)
06 — MARKETING & REPUTATION      (reviews, backlinks)
07 — FINANCE                     (payments → closeout, qb-reconciler)
08 — FOLLOW-UP                   (post-service follow-ups)
09 — DISQUALIFICATION & LOST     (lost lead handling)
```

### Mapping Table (GHL Trigger → Railway Endpoint)

| GHL Trigger Event | GHL Workflow Folder | Railway Service | Endpoint |
|---|---|---|---|
| Contact created | 01 | lead-engager | `/webhook/inbound-message` |
| Inbound SMS received | 01 | lead-engager | `/webhook/inbound-message` |
| Missed call | 01 | lead-engager | `/webhook/missed-call` |
| Call completed (first time) | 01 | lead-call-qualifier | `/webhook/call-completed` |
| Call completed (priority) | 01 | lead-call-qualifier | `/webhook/call-completed/immediate` |
| Tag "estimate-request" added | 02 | estimate-agent | `/webhook/estimate-request` |
| Opportunity stage → Estimate | 02 | estimate-agent | `/webhook` |
| Appointment status changed | 03 | appointment-tracker | `/webhook/appointment` |
| Opportunity stage → In-Shop | 04 | monday-sync | `/webhook/vehicle-move` |
| Note created in GHL | 04 | monday-sync | `/webhook/ghl-note` |
| Outbound SMS sent | 05 | response-tracker | `/webhook/outbound` |
| Inbound SMS received | 05 | response-tracker | `/webhook/inbound` |
| Any automated SMS queued | 05 | message-gate | `/gate/check-and-send` |
| Payment cleared (Monday) | 07 | closeout-agent | `/webhook` |
| Finance board change | 07 | qb-reconciler | `/webhook/monday-finance-change` |

---

## 7. Known Conflicts & Guardrails

### CONFLICT: Triple Conversation Handler
Every inbound message fires 3 GHL workflows → 3 Railway endpoints. Relies on dedup to prevent triple-processing. **Fix**: Consolidate to single webhook, fan out internally.

### CONFLICT: Follow-Up Fragmentation (6+ systems)
9 different systems can send follow-up messages. Message Gate only gates Railway-sent SMS, not GHL-native workflow SMS or external agents. **Fix**: Route ALL automated SMS through message-gate.

### OVERLAP: Estimate Pipeline (3 layers)
GHL workflow → Railway estimate-agent → orchestrator. Intentional, but 3 published GHL workflow versions exist. **Fix**: Consolidate to one live version.

### OVERLAP: Call Processing (4 systems)
One completed call touches 4 Railway services + 2 GHL workflows. Each does something different (transcribe, qualify, log, analyze). Fan-out is wide. **Fix**: Document the fan-out, add correlation IDs.

### OVERLAP: Monday.com Writers (4+)
10+ systems write to Monday.com boards. Monday API has concurrency limits. **Fix**: Add retry + backoff to all Monday writers. Consider a write queue.

### Guardrails to Implement for Any New Business
1. **Message Gate is mandatory** — never let multiple services send SMS independently
2. **One webhook version per trigger** — delete old GHL workflow versions
3. **Correlation IDs** — pass `contactId` + `timestamp` through entire chain for debugging
4. **Health checks on every service** — Railway will restart unhealthy services
5. **Heartbeat endpoints** — for orchestrator liveness checks
6. **Non-fatal error handling** — webhook handlers must always return 200, log errors internally

---

## 8. Duplication Checklist

To stand up this architecture for a new business:

### Phase 1: Foundation (Day 1)
- [ ] Create Railway project
- [ ] Set up GHL sub-account with workflow folder structure (00–09)
- [ ] Deploy **message-gate** first (all SMS flows depend on it)
- [ ] Deploy **response-tracker** (tag management)
- [ ] Configure GHL webhook URLs pointing to Railway service domains

### Phase 2: Lead Pipeline (Day 2-3)
- [ ] Deploy **lead-engager** with inbound message + missed call webhooks
- [ ] Deploy **lead-call-qualifier** with call-completed webhook
- [ ] Create GHL workflows: contact created → engager, call completed → qualifier
- [ ] Test: create test contact → verify SMS engagement fires → verify call qualification

### Phase 3: Estimate & Appointments (Day 4-5)
- [ ] Deploy **estimate-agent** (customize AI prompts for new business)
- [ ] Deploy **appointment-tracker**
- [ ] Wire GHL workflows for estimate requests + appointment events
- [ ] Connect Slack for no-show alerts

### Phase 4: Operations (Day 6-7)
- [ ] Deploy **monday-sync** (customize board IDs for new Monday workspace)
- [ ] Deploy **new-client-automation** (customize intake spreadsheet)
- [ ] Deploy **board-sla-tagger** (customize SLA thresholds)
- [ ] Wire GHL workflows for vehicle moves + notes

### Phase 5: Finance & Closeout (Day 8-9)
- [ ] Deploy **qb-reconciler** (connect QuickBooks, configure Monday Finance board)
- [ ] Deploy **closeout-agent** (customize close-out SMS templates)
- [ ] Wire payment-cleared trigger

### Phase 6: Voice & Calls (Day 10)
- [ ] Deploy **call-intel** (connect Twilio account)
- [ ] Deploy **voice-bridge** if using AI voice (connect ElevenLabs/OpenAI)
- [ ] Deploy **aircall-agent** if using Aircall
- [ ] Wire Twilio status callbacks

### Phase 7: Marketing & SEO (Optional)
- [ ] Deploy **gmail-estimate-agent** (connect Gmail, configure Slack approvals)
- [ ] Deploy **backlink-blog-writer** + **seo-scout** + **lsa-tracker**

### Per-Service Env Vars Template
```bash
# Required for ALL services
PORT=3000
GHL_API_KEY=              # GoHighLevel API key (full scope)
GHL_LOCATION_ID=          # GHL location ID

# Required for Monday-connected services
MONDAY_API_TOKEN=         # Monday.com API token

# Required for SMS-sending services
MESSAGE_GATE_URL=         # URL of message-gate Railway service

# Required for Slack-connected services
SLACK_BOT_TOKEN=          # Slack bot token
SLACK_SIGNING_SECRET=     # Slack signing secret

# Required for QB services
QB_ACCESS_TOKEN=          # QuickBooks access token
QB_REALM_ID=              # QuickBooks realm/company ID

# Required for voice services
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
ELEVENLABS_API_KEY=       # (if using ElevenLabs TTS)
OPENAI_API_KEY=           # (if using GPT Realtime)

# Required for email services
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REFRESH_TOKEN=

# Optional: Orchestrator
PAPERCLIP_API_KEY=        # (if using Paperclip orchestration)
SUPABASE_URL=             # (if logging to Supabase)
SUPABASE_KEY=
SENTRY_DSN=               # (error tracking)
REDIS_URL=                # (if service needs caching/dedup)
```

---

## Quick Reference: Service Count by Category

| Category | Services | Webhook-based | Cron/Polling |
|----------|----------|---------------|-------------|
| Lead Intake | 3 | 3 | 0 |
| Estimate & Sales | 3 | 2 | 1 |
| Message & Comms | 5 | 2 | 3 |
| Operations & Sync | 4 | 2 | 2 |
| Insurance & Adjuster | 3 | 1 | 2 |
| Voice & Calls | 4 | 2 | 2 |
| Finance | 2 | 1 | 1 |
| Marketing & SEO | 4 | 0 | 4 |
| Infrastructure | 1 | 1 | 0 |
| Monitoring | 1 | 0 | 1 |
| **Total** | **30** | **14** | **16** |
