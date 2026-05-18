# Duplication Checklist

Step-by-step guide to stand up this architecture for a new business.

## Prerequisites

- [ ] Railway account created
- [ ] GoHighLevel sub-account provisioned
- [ ] Monday.com workspace created
- [ ] Slack workspace with bot app created
- [ ] Twilio account (if using voice features)
- [ ] QuickBooks Online connected (if using finance features)
- [ ] Domain for the business (for Railway custom domains)

## Phase 1: Foundation (Day 1)

### Railway
- [ ] Create Railway project (one project = one business)
- [ ] Set up shared environment variables in Railway project settings

### GHL
- [ ] Create workflow folder structure (00–09, see GHL-WORKFLOW-MAP.md)
- [ ] Create test contact for webhook testing

### Deploy Core Services
- [ ] **message-gate** — deploy first, all SMS flows depend on it
  - Set `GHL_API_KEY`, `GHL_LOCATION_ID`, rate limit env vars
  - Verify: `curl https://YOUR-MESSAGE-GATE.up.railway.app/health`
- [ ] **response-tracker** — deploy second, tag management
  - Set `GHL_API_KEY`, `GHL_LOCATION_ID`, `MESSAGE_GATE_URL`
  - Wire GHL workflows: outbound SMS → `/webhook/outbound`, inbound SMS → `/webhook/inbound`

## Phase 2: Lead Pipeline (Day 2-3)

- [ ] Deploy **lead-engager**
  - Set env vars including `MESSAGE_GATE_URL`, `ANTHROPIC_API_KEY`
  - Wire GHL workflows: contact created → `/webhook/inbound-message`
  - Wire GHL workflows: missed call → `/webhook/missed-call`
  - **Test**: Create test contact → verify SMS engagement fires (check message-gate logs)

- [ ] Deploy **lead-call-qualifier**
  - Set env vars including `SLACK_BOT_TOKEN`, `REDIS_URL`
  - Wire GHL workflows: call completed → `/webhook/call-completed`
  - **Test**: Make test call → verify qualification + Slack alert

- [ ] Customize AI prompts for business type (collision repair, dental, HVAC, etc.)

## Phase 3: Estimate & Appointments (Day 4-5)

- [ ] Deploy **estimate-agent**
  - Customize estimate generation prompts for business type
  - Wire GHL: opportunity stage → Estimate triggers `/webhook`
  - Wire GHL: tag "estimate-request" triggers `/webhook/estimate-request`
  - **Test**: Move test opportunity to Estimate stage → verify estimate generated

- [ ] Deploy **appointment-tracker**
  - Connect Slack workspace, set channel for no-show alerts
  - Wire GHL: appointment status changed → `/webhook/appointment`
  - Set up Slack interactivity URL → `https://YOUR-SERVICE.up.railway.app/slack/interactions`
  - **Test**: Mark test appointment as no-show → verify Slack alert

## Phase 4: Operations (Day 6-7)

- [ ] Deploy **monday-sync**
  - Set `MONDAY_BOARD_ID` to main operations board
  - Wire GHL: opportunity stage change → `/webhook/vehicle-move`
  - Wire GHL: note created → `/webhook/ghl-note`
  - **Test**: Add note in GHL → verify it appears on Monday board

- [ ] Deploy **closeout-agent**
  - Set `MESSAGE_GATE_URL`, `SUPABASE_URL` (if logging)
  - Wire trigger: Finance board "Payment Cleared" checkbox → `/webhook`
  - **Test**: Check box on test item → verify close-out SMS + Monday update

## Phase 5: Finance (Day 8-9)

- [ ] Deploy **qb-reconciler**
  - Connect QuickBooks OAuth tokens
  - Set `MONDAY_FINANCE_BOARD_ID`
  - Wire Monday webhook: finance board change → `/webhook/monday-finance-change`
  - Set up cron or manual trigger for `/run`
  - **Test**: Run reconciliation → verify QB ↔ Monday match

## Phase 6: Voice & Calls (Day 10)

- [ ] Deploy **call-intel**
  - Connect Twilio
  - Set Twilio status callback URL → `https://YOUR-SERVICE.up.railway.app/webhook/twilio-status`
  - **Test**: Make test call → verify transcript extracted + GHL updated

- [ ] Deploy **voice-bridge** (if using AI voice)
  - Connect ElevenLabs / OpenAI
  - Set up Twilio to connect WebSocket to voice-bridge
  - **Test**: Call test number → verify AI voice responds

## Phase 7: Marketing & SEO (Optional)

- [ ] Deploy backlink-blog-writer, seo-scout, lsa-tracker as needed
- [ ] These are cron-based, no GHL wiring needed

## Phase 8: Monitoring (Day 11)

- [ ] Create Healthchecks.io account + project
- [ ] Create 6 checks (see `docs/MONITORING.md` for details):
  - [ ] Message Gate Capacity
  - [ ] Webhook Delivery Success Rate
  - [ ] End-to-End Pipeline Heartbeat
  - [ ] Cross-Service Correlation
  - [ ] GHL Workflow Errors
  - [ ] Monday.com Write Conflicts
- [ ] Deploy **monitoring** service
  - Set `HC_*_PING` env vars with ping slugs from Healthchecks.io
  - Set `WEBHOOK_SMOKE_ENDPOINTS` with all Railway webhook URLs
  - Set `CORRELATION_SERVICES` with all call-event downstream services
  - Set `GATE_MONITOR_CONTACTS` with 3-5 recent contact IDs
- [ ] Run `curl https://your-monitoring.up.railway.app/run-all` and verify all checks pass
- [ ] Configure Healthchecks.io notification channels (Slack, email, Telegram)
- [ ] Add smoke-test guard to all webhook handlers (see `docs/MONITORING.md`)
- [ ] Set up Railway cron or external trigger to run `/run-all` every 15 minutes

## Post-Deploy Verification

- [ ] All services show green health checks in Railway dashboard
- [ ] All 6 Healthchecks.io checks show green
- [ ] Create a test lead end-to-end: new contact → SMS → call → estimate → appointment → in-shop → payment → close-out
- [ ] Verify Slack notifications fire at each stage
- [ ] Verify Monday board updates at each stage
- [ ] Verify message-gate rate limits work (send 6+ automated SMS to same contact)
- [ ] Check Railway logs for any errors

## Customization Points

For each new business, these need to be customized:
1. **AI prompts** in lead-engager, lead-call-qualifier, estimate-agent
2. **GHL pipeline stages** — map to your business pipeline
3. **Monday.com board structure** — create boards for deals, finance, operations
4. **Slack channels** — create channels for alerts (#leads, #estimates, #no-shows, #finance)
5. **SMS templates** — customize close-out, missed call, follow-up messages
6. **Business hours** — set in message-gate and lead-engager
