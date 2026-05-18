# Webhook Registry

Every Railway endpoint, what triggers it, and what it does.

## Lead Lifecycle

| Method | Endpoint | Service | GHL Trigger | What It Does |
|--------|----------|---------|-------------|-------------|
| POST | `/webhook/inbound-message` | lead-engager | Inbound SMS | AI-reply to new lead SMS |
| POST | `/webhook/missed-call` | lead-engager | Missed call | "Sorry we missed you" SMS |
| POST | `/webhook/send-gated-sms` | lead-engager | Internal | Rate-limited outbound SMS |
| POST | `/webhook/call-completed` | lead-call-qualifier | Call completed | Analyze + qualify call |
| POST | `/webhook/call-completed/immediate` | lead-call-qualifier | Priority call | Skip queue, process now |
| POST | `/webhook/requalify` | lead-call-qualifier | Tag added | Re-score existing lead |
| POST | `/webhook/aircall` | lead-call-qualifier | Aircall event | Map to qualification flow |
| POST | `/webhook/call-complete` | call-source-tagger | Call completed | Tag contact with source |

## Estimate & Appointment

| Method | Endpoint | Service | GHL Trigger | What It Does |
|--------|----------|---------|-------------|-------------|
| POST | `/webhook` | estimate-agent | Opp → Estimate stage | Generate AI estimate |
| POST | `/webhook/call-assign` | estimate-agent | Manual assign | Route to estimator |
| POST | `/webhook/estimate-request` | estimate-agent | Tag/form | Explicit estimate request |
| POST | `/webhook/appointment` | appointment-tracker | Appointment status | Track no-shows |
| POST | `/slack/interactions` | appointment-tracker | Slack button | Handle action buttons |

## Operations & Sync

| Method | Endpoint | Service | GHL Trigger | What It Does |
|--------|----------|---------|-------------|-------------|
| POST | `/webhook/call-complete` | monday-sync | Call completed | Sync call to Monday |
| POST | `/webhook/ghl-note` | monday-sync | Note created | Sync note to Monday |
| POST | `/webhook/vehicle-move` | monday-sync | Opp stage change | Update Monday status |
| POST | `/webhook` | closeout-agent | Payment cleared | Close-out automation |
| POST | `/webhook/manual-trigger` | adjuster-followup | Manual | Email adjuster |

## Message Tracking

| Method | Endpoint | Service | GHL Trigger | What It Does |
|--------|----------|---------|-------------|-------------|
| POST | `/webhook/outbound` | response-tracker | Outbound SMS | Add "awaiting-reply" tag |
| POST | `/webhook/inbound` | response-tracker | Inbound SMS | Remove "awaiting-reply" tag |
| POST | `/gate/check-and-send` | message-gate | Internal | Check caps → send SMS |
| POST | `/gate/record-inbound` | message-gate | Internal | Log inbound for caps |
| GET | `/gate/status/:contactId` | message-gate | Internal | Check current caps |

## Finance

| Method | Endpoint | Service | Trigger | What It Does |
|--------|----------|---------|---------|-------------|
| POST | `/run` | qb-reconciler | Cron/manual | Run reconciliation |
| POST | `/webhook/heartbeat` | qb-reconciler | Orchestrator | Liveness check |
| POST | `/webhook/check-photo` | qb-reconciler | Photo upload | OCR check image |
| POST | `/webhook/monday-finance-change` | qb-reconciler | Monday webhook | Sync to QB |

## Voice / Twilio

| Method | Endpoint | Service | Trigger | What It Does |
|--------|----------|---------|---------|-------------|
| POST | `/webhook/twilio-status` | call-intel | Twilio callback | Transcript + GHL update |
| WS | `/twilio` | voice-bridge | Twilio connect | ConversationRelay (Claude) |
| WS | `/twilio-realtime` | voice-bridge | Twilio connect | Realtime API (GPT) |

## Aircall (Full Agent)

| Method | Endpoint | Service | Trigger | What It Does |
|--------|----------|---------|---------|-------------|
| POST | `/webhook/call-completed` | aircall-agent | Aircall | Call analysis |
| POST | `/webhook/aircall` | aircall-agent | Aircall | Generic event |
| POST | `/aircall/smart-route` | aircall-agent | Internal | Smart call routing |
| POST | `/webhook/send-sms` | aircall-agent | Internal | Send SMS via GHL |
| POST | `/webhook/prepare-transfer` | aircall-agent | Internal | Prep call transfer |
| GET | `/webhook/transfer-context` | aircall-agent | Internal | Get transfer context |
| POST | `/webhook/ringcentral-missed` | aircall-agent | RingCentral | Missed call handler |
| POST | `/analyze/batch` | aircall-agent | Internal | Batch call analysis |
| ALL | `/summary/daily` | aircall-agent | Cron | Daily summary |
| ALL | `/summary/weekly` | aircall-agent | Cron | Weekly summary |
| ALL | `/safety-net` | aircall-agent | Cron | Catch unhandled calls |
