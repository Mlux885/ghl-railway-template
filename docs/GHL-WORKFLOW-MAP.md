# GHL Workflow → Railway Mapping

## GHL Workflow Folder Structure

Organize GHL workflows into numbered folders for clarity:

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

## Mapping Table

| GHL Trigger Event | Folder | Railway Service | Endpoint | Notes |
|---|---|---|---|---|
| Contact created | 01 | lead-engager | `/webhook/inbound-message` | First-touch SMS |
| Inbound SMS received | 01 | lead-engager | `/webhook/inbound-message` | AI response |
| Missed call | 01 | lead-engager | `/webhook/missed-call` | Auto-SMS |
| Call completed (first) | 01 | lead-call-qualifier | `/webhook/call-completed` | Qualify lead |
| Call completed (priority) | 01 | lead-call-qualifier | `/webhook/call-completed/immediate` | Skip queue |
| Tag "estimate-request" | 02 | estimate-agent | `/webhook/estimate-request` | Generate estimate |
| Opp → Estimate stage | 02 | estimate-agent | `/webhook` | Main trigger |
| Appointment status changed | 03 | appointment-tracker | `/webhook/appointment` | No-show tracking |
| Opp → In-Shop stage | 04 | monday-sync | `/webhook/vehicle-move` | Monday update |
| Note created in GHL | 04 | monday-sync | `/webhook/ghl-note` | Sync to Monday |
| Outbound SMS sent | 05 | response-tracker | `/webhook/outbound` | Tag management |
| Inbound SMS received | 05 | response-tracker | `/webhook/inbound` | Tag management |
| Automated SMS queued | 05 | message-gate | `/gate/check-and-send` | Rate limiting |
| Payment cleared | 07 | closeout-agent | `/webhook` | Close-out flow |
| Finance board change | 07 | qb-reconciler | `/webhook/monday-finance-change` | QB sync |

## How to Wire a GHL Workflow

1. **Create workflow** in the appropriate folder
2. **Set trigger**: Contact Created / Tag Added / Opportunity Stage Changed / etc.
3. **Add webhook action**: POST to `https://YOUR-SERVICE.up.railway.app/webhook/ENDPOINT`
4. **Map fields**: Pass `contactId`, `opportunityId`, and relevant data in the webhook body
5. **Test**: Create a test contact and verify the Railway service logs show the webhook received

## Webhook Body Convention

All GHL→Railway webhooks should send at minimum:

```json
{
  "contactId": "{{contact.id}}",
  "type": "EVENT_TYPE",
  "timestamp": "{{date.now}}"
}
```

Additional fields per event type:

```json
// Call events
{ "callId": "...", "duration": 120, "direction": "inbound", "phone": "+1..." }

// Opportunity events
{ "opportunityId": "...", "pipelineId": "...", "stageId": "...", "fromStage": "...", "toStage": "..." }

// Appointment events
{ "appointmentId": "...", "calendarId": "...", "status": "showed|no_show|cancelled" }

// Message events
{ "conversationId": "...", "message": "...", "direction": "inbound|outbound" }
```
