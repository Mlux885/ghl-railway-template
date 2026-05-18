# Known Conflicts & Guardrails

Lessons learned from running 29+ Railway services in production.

## Conflicts

### 1. Triple Conversation Handler
**Problem**: Every inbound message fires multiple GHL workflows, each hitting a different Railway endpoint. Relies on dedup to prevent triple-processing.
**Impact**: If dedup fails or timing overlaps, customer gets 3 responses.
**Fix**: Consolidate to single webhook endpoint, fan out internally. Or use message-gate as the single entry point.

### 2. Follow-Up Fragmentation (6+ systems)
**Problem**: Multiple systems can send follow-up messages independently:
- GHL native workflow SMS
- Railway lead-engager
- Railway status-composer
- Railway customer-sms-updater
- Orchestrator agents
- Manual team sends

Message Gate only gates Railway-sent SMS, not GHL-native or external.

**Impact**: Customer gets SMS from 3+ systems within minutes.
**Fix**: Route ALL automated SMS through message-gate. Disable GHL native workflow SMS actions — use webhooks to Railway instead.

### 3. Estimate Pipeline (3 layers)
**Problem**: GHL workflow → Railway estimate-agent → orchestrator. Intentional design but multiple GHL workflow versions exist for same trigger.
**Impact**: Duplicate estimate processing.
**Fix**: Keep ONE published GHL workflow per trigger. Delete or unpublish old versions.

## Overlaps

### 4. Call Processing Fan-Out
**Problem**: One completed call touches 4+ Railway services (transcribe, qualify, log to Monday, analyze). Each does something different, but fan-out is wide.
**Impact**: If any link breaks, downstream effects are hard to trace.
**Fix**: Add correlation IDs. Pass `callId` + `contactId` through all services. Log with consistent format.

### 5. Monday.com Writers (4+)
**Problem**: 10+ systems write to Monday.com boards. Monday API has concurrency limits and drops requests under load.
**Impact**: Lost updates, inconsistent board state.
**Fix**: Add retry with exponential backoff to ALL Monday writers. Consider a write queue service.

## Guardrails (Apply to Every Deployment)

1. **Message Gate is mandatory** — no service sends SMS directly to GHL. Always go through message-gate.
2. **One GHL workflow version per trigger** — when updating a workflow, unpublish the old one.
3. **Health checks on every service** — Railway uses these to restart crashed services.
4. **Webhook handlers always return 200** — log errors internally, never let webhook fail. GHL retries failed webhooks and causes duplicate processing.
5. **Correlation IDs everywhere** — `contactId` + `timestamp` minimum. Pass through entire chain.
6. **Monitor GHL workflow errors separately** — GHL-native workflow failures don't show in Railway logs. Check GHL workflow error dashboard.
7. **Rate limit Monday.com writes** — max 60 requests/minute per board. Queue writes if needed.
8. **Never auto-send customer-facing messages without gate** — drafts are fine, sends go through message-gate.
