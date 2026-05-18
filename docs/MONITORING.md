# Monitoring Service — Healthchecks.io Integration

6 checks that complement (not duplicate) API-level smoke tests. These focus on **business-level health** — is the pipeline actually working end-to-end?

## What This Covers vs. What Smoke Tests Cover

| Layer | Smoke Tests (Hermes/external) | This Service |
|-------|-------------------------------|-------------|
| API reachable? | GHL, Monday, Gmail, Slack, QB, Twilio | -- |
| Website up? | mlux.io, admin.mlux.io | -- |
| Railway service alive? | /health checks per service | -- |
| **Message gate capacity** | -- | Are contacts hitting rate limits? |
| **Webhooks deliverable?** | -- | Can we POST to each endpoint and get 200? |
| **Pipeline flows E2E?** | -- | Synthetic contact traverses full pipeline |
| **All call-event services alive?** | -- | All 4+ downstream services healthy simultaneously |
| **GHL workflows healthy?** | -- | Workflow list accessible, no silent failures |
| **Monday write conflicts?** | -- | API reachable + write cycle succeeds + rate limits OK |

## Checks

### 1. Message Gate Capacity (`/check/message-gate-capacity`)
- Queries gate status for configured test contacts
- Detects: over-blocking (all contacts capped), under-blocking (no limits applied)
- Env: `MESSAGE_GATE_URL`, `GATE_MONITOR_CONTACTS` (comma-separated contact IDs)

### 2. Webhook Delivery (`/check/webhook-delivery`)
- POSTs `{ _smokeTest: true }` with `X-Smoke-Test: true` header to each configured endpoint
- Services should recognize `_smokeTest` and return 200 without processing
- Env: `WEBHOOK_SMOKE_ENDPOINTS` (format: `name|url,name|url`)

### 3. Pipeline Heartbeat (`/check/pipeline-heartbeat`)
- Creates synthetic test contact in GHL (`_SMOKE_TEST` prefix, `smoke-test` tag)
- Verifies contact creation, downstream awareness, then cleans up (deletes contact)
- Env: `GHL_API_KEY`, `GHL_LOCATION_ID`, optionally `MESSAGE_GATE_URL`

### 4. Cross-Service Correlation (`/check/cross-service-correlation`)
- Checks that ALL services expected to process a call-completed event are alive simultaneously
- If qualifier is up but monday-sync is down, that's a correlation failure
- Env: `CORRELATION_SERVICES` (format: `name|url,name|url`)

### 5. GHL Workflow Errors (`/check/ghl-workflow-errors`)
- Fetches workflow list from GHL API
- Checks total count, active vs draft ratio
- GHL workflow failures are invisible in Railway logs — this catches them
- Env: `GHL_API_KEY`, `GHL_LOCATION_ID`

### 6. Monday Write Conflicts (`/check/monday-write-conflicts`)
- Checks API complexity/rate limit status
- Optionally runs a write cycle (create test item → delete)
- Detects: API throttling, write failures, approaching rate limits
- Env: `MONDAY_API_TOKEN`, optionally `MONDAY_TEST_BOARD_ID`

## Running

```bash
# Run all checks at once
curl https://your-monitoring.up.railway.app/run-all

# Run individual check
curl -X POST https://your-monitoring.up.railway.app/check/webhook-delivery

# Set up Railway cron to run all checks every 15 minutes
# In railway.toml, add a second service with:
# cronSchedule = "*/15 * * * *"
# startCommand = "curl -s http://localhost:3000/run-all"
```

## Setting Up Healthchecks.io

1. Create account at healthchecks.io
2. Create 6 checks (one per monitor), each with:
   - **Timeout**: 1800s (30 min) — if no ping in 30 min, alert
   - **Grace**: 300s (5 min)
3. Copy each check's ping slug into the env vars
4. Configure notification channels (Slack, email, Telegram)

## Webhook Smoke Test Pattern

Services should handle the `_smokeTest` flag gracefully:

```javascript
app.post('/webhook/example', async (req, res) => {
  if (req.body._smokeTest || req.headers['x-smoke-test'] === 'true') {
    return res.json({ ok: true, smokeTest: true });
  }
  // ... normal business logic ...
});
```

Add this guard to every webhook handler when deploying the monitoring service.
