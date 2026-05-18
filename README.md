# GHL + Railway Webhook Architecture Template

Production-proven webhook architecture for service businesses using **GoHighLevel** (CRM) + **Railway** (hosting) + **Monday.com** (operations) + **QuickBooks** (finance).

Originally built for a collision repair business running 29 Railway services, 117 GHL workflows, and processing thousands of leads/calls/estimates per month.

## Architecture

```
┌─────────────────┐     webhooks      ┌──────────────────┐     API calls     ┌──────────────┐
│   GoHighLevel    │ ──────POST──────► │  Railway Services │ ──────────────►  │  Monday.com  │
│   (CRM + SMS)    │ ◄──── API ─────── │  (Node/Express)   │ ──────────────►  │  QuickBooks  │
└─────────────────┘                    └──────────────────┘                   │  Slack       │
        │                                      │                              │  Supabase    │
   GHL Workflows                          WebSocket                           │  Gmail       │
   (trigger on CRM events)                     │                              └──────────────┘
                                       ┌───────┴────────┐
                                       │  Twilio/Aircall │
                                       │  (Voice/SMS)    │
                                       └────────────────┘
```

## What's Included

```
services/
├── lead-engager/              # First-touch SMS engagement for new leads
├── lead-call-qualifier/       # Analyzes & qualifies first sales calls
├── estimate-agent/            # AI-generates repair estimates from conversations
├── appointment-tracker/       # Tracks no-shows, Slack alerts
├── message-gate/              # Universal SMS throttle (DEPLOY FIRST)
├── response-tracker/          # Outbound/inbound message tag management
├── monday-sync/               # GHL ↔ Monday.com bidirectional sync
├── closeout-agent/            # Payment cleared → close-out automation
├── qb-reconciler/             # QuickBooks ↔ Monday Finance reconciliation
├── call-intel/                # Twilio call transcripts + GHL updates
├── voice-bridge/              # WebSocket: Twilio → AI voice (Claude/GPT)
├── new-client-automation/     # Intake pipeline: Sheets → GHL + Monday + Slack
├── board-sla-tagger/          # Daily SLA scan on Monday boards
├── customer-sms-updater/      # Status SMS from Monday board changes
├── monitoring/                # Healthchecks.io integration (6 checks)
├── _shared/lib/               # Shared libraries (GHL, Monday, Slack, env, middleware)
└── _template/                 # Blank starter for new services

docs/
├── ARCHITECTURE.md            # Full architecture reference
├── WEBHOOK-REGISTRY.md        # Every endpoint, what triggers it, what it does
├── GHL-WORKFLOW-MAP.md        # GHL workflow folders → Railway endpoints
├── CONFLICTS.md               # Known conflicts, overlaps, guardrails
├── MONITORING.md              # Monitoring service details
└── DUPLICATION-CHECKLIST.md   # Step-by-step standup for new business

docker-compose.yml             # Run all services locally (15 services + Redis)
```

## Quick Start

1. **Use this template** → click "Use this template" on GitHub
2. **Copy `.env.example`** → `.env` in each service you need
3. **Local dev**: `docker compose up` (runs all 15 services + Redis)
4. **Deploy message-gate first** (all SMS flows depend on it)
5. **Follow `docs/DUPLICATION-CHECKLIST.md`** phase by phase
6. **Wire GHL workflows** to point at your Railway service URLs

## Service Categories

| Category | Services | Pattern |
|----------|----------|---------|
| Lead Intake | lead-engager, lead-call-qualifier | Webhook |
| Estimate & Sales | estimate-agent, appointment-tracker | Webhook |
| Message Layer | message-gate, response-tracker | Webhook |
| Operations | monday-sync, closeout-agent, new-client-automation, board-sla-tagger, customer-sms-updater | Webhook + Polling + Cron |
| Finance | qb-reconciler | Webhook + Cron |
| Voice | call-intel, voice-bridge | Webhook + WebSocket |
| Monitoring | monitoring | Healthchecks.io + Cron |

## Key Design Decisions

- **Message Gate is mandatory** — never let multiple services send SMS independently
- **One webhook version per GHL trigger** — delete old workflow versions
- **Health checks on every service** — Railway restarts unhealthy services
- **Non-fatal error handling** — webhook handlers always return 200, log errors internally
- **Correlation IDs** — pass `contactId` + timestamp through entire chain
- **Shared libraries** — `_shared/lib/` for GHL, Monday, Slack, env validation, request logging
- **Smoke test guard** — every webhook handler checks `_smokeTest` flag for monitoring
- **Docker Compose** — run all 15 services locally with `docker compose up`

## Tech Stack

- **Runtime**: Node.js 20 (Express)
- **Hosting**: Railway (Docker or Nixpacks)
- **CRM**: GoHighLevel
- **Operations**: Monday.com
- **Finance**: QuickBooks Online
- **Voice**: Twilio + ElevenLabs/OpenAI
- **Notifications**: Slack
- **Database**: Supabase (optional)
- **Cache**: Redis (optional, for dedup)

## License

MIT
