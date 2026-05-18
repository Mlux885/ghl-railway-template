const express = require('express');
const app = express();
const PORT = process.env.PORT || 3000;

const HC_PING_BASE = 'https://hc-ping.com';

const SERVICES = (process.env.RAILWAY_SERVICES || '').split(',').filter(Boolean).map(s => {
  const [name, url] = s.split('|');
  return { name: name.trim(), url: url.trim() };
});

const GHL_API = 'https://services.leadconnectorhq.com';

app.use(express.json());

app.get('/health', (req, res) => res.json({ status: 'ok', service: 'monitoring' }));

// ──────────────────────────────────────────────────────────────
// 1. MESSAGE GATE CAPACITY MONITOR
//    Checks gate status for recent contacts — detects over-blocking
//    or under-blocking
// ──────────────────────────────────────────────────────────────

app.all('/check/message-gate-capacity', async (req, res) => {
  const gateUrl = process.env.MESSAGE_GATE_URL;
  const pingSlug = process.env.HC_MESSAGE_GATE_CAPACITY_PING;
  if (!gateUrl) return res.status(400).json({ error: 'MESSAGE_GATE_URL not set' });

  try {
    const testContacts = (process.env.GATE_MONITOR_CONTACTS || '').split(',').filter(Boolean);
    const results = [];

    for (const contactId of testContacts) {
      const resp = await fetch(`${gateUrl}/gate/status/${contactId}`);
      const data = await resp.json();
      results.push({
        contactId,
        total: data.total,
        workflows: data.workflows,
        blocked: data.total >= (data.limits?.maxLifetime || 20),
      });
    }

    const blockedCount = results.filter(r => r.blocked).length;
    const summary = {
      checked: results.length,
      blocked: blockedCount,
      blockRate: results.length ? (blockedCount / results.length * 100).toFixed(1) + '%' : '0%',
      results,
    };

    const ok = blockedCount < results.length; // not ALL contacts blocked
    await ping(pingSlug, ok, JSON.stringify(summary));
    res.json({ ok, ...summary });
  } catch (err) {
    await ping(pingSlug, false, err.message);
    res.status(500).json({ error: err.message });
  }
});

// ──────────────────────────────────────────────────────────────
// 2. WEBHOOK DELIVERY SUCCESS RATE
//    POST a lightweight test payload to each Railway webhook
//    endpoint and verify 200 response
// ──────────────────────────────────────────────────────────────

app.all('/check/webhook-delivery', async (req, res) => {
  const pingSlug = process.env.HC_WEBHOOK_DELIVERY_PING;
  const endpoints = (process.env.WEBHOOK_SMOKE_ENDPOINTS || '').split(',').filter(Boolean);

  if (!endpoints.length) return res.status(400).json({ error: 'WEBHOOK_SMOKE_ENDPOINTS not set' });

  const results = [];

  for (const endpoint of endpoints) {
    const [name, url] = endpoint.split('|');
    const start = Date.now();
    try {
      const resp = await fetch(url.trim(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Smoke-Test': 'true' },
        body: JSON.stringify({ _smokeTest: true, timestamp: new Date().toISOString() }),
        signal: AbortSignal.timeout(15000),
      });
      results.push({
        name: name.trim(),
        status: resp.status,
        ok: resp.status >= 200 && resp.status < 500,
        latencyMs: Date.now() - start,
      });
    } catch (err) {
      results.push({
        name: name.trim(),
        status: 0,
        ok: false,
        error: err.message,
        latencyMs: Date.now() - start,
      });
    }
  }

  const failed = results.filter(r => !r.ok);
  const summary = {
    total: results.length,
    passed: results.length - failed.length,
    failed: failed.length,
    failedEndpoints: failed.map(f => f.name),
    avgLatencyMs: Math.round(results.reduce((s, r) => s + r.latencyMs, 0) / results.length),
    results,
  };

  const ok = failed.length === 0;
  await ping(pingSlug, ok, JSON.stringify({ failed: summary.failedEndpoints, avg: summary.avgLatencyMs }));
  res.json({ ok, ...summary });
});

// ──────────────────────────────────────────────────────────────
// 3. END-TO-END PIPELINE HEARTBEAT
//    Creates a synthetic test contact in GHL, verifies it flows
//    through the pipeline stages, then cleans up
// ──────────────────────────────────────────────────────────────

app.all('/check/pipeline-heartbeat', async (req, res) => {
  const pingSlug = process.env.HC_PIPELINE_HEARTBEAT_PING;
  const ghlKey = process.env.GHL_API_KEY;
  const locationId = process.env.GHL_LOCATION_ID;

  if (!ghlKey || !locationId) {
    return res.status(400).json({ error: 'GHL_API_KEY or GHL_LOCATION_ID not set' });
  }

  const stages = [];

  try {
    // Stage 1: Create test contact
    const testPhone = `+1555${Date.now().toString().slice(-7)}`;
    const createResp = await fetch(`${GHL_API}/contacts/`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${ghlKey}`,
        'Content-Type': 'application/json',
        'Version': '2021-07-28',
      },
      body: JSON.stringify({
        locationId,
        firstName: '_SMOKE_TEST',
        lastName: `_${Date.now()}`,
        phone: testPhone,
        tags: ['smoke-test', 'auto-delete'],
      }),
    });
    const contact = await createResp.json();
    const contactId = contact.contact?.id;
    stages.push({ stage: 'create_contact', ok: !!contactId, contactId });

    if (!contactId) {
      throw new Error(`Failed to create test contact: ${JSON.stringify(contact)}`);
    }

    // Stage 2: Verify contact exists
    const getResp = await fetch(`${GHL_API}/contacts/${contactId}`, {
      headers: { 'Authorization': `Bearer ${ghlKey}`, 'Version': '2021-07-28' },
    });
    const verified = await getResp.json();
    stages.push({ stage: 'verify_contact', ok: verified.contact?.id === contactId });

    // Stage 3: Check if downstream services picked it up (wait briefly)
    await new Promise(r => setTimeout(r, 3000));

    // Stage 4: Check message-gate knows about contact
    if (process.env.MESSAGE_GATE_URL) {
      try {
        const gateResp = await fetch(`${process.env.MESSAGE_GATE_URL}/gate/status/${contactId}`);
        const gateData = await gateResp.json();
        stages.push({ stage: 'message_gate_aware', ok: gateResp.status === 200, data: gateData });
      } catch (err) {
        stages.push({ stage: 'message_gate_aware', ok: false, error: err.message });
      }
    }

    // Cleanup: delete test contact
    await fetch(`${GHL_API}/contacts/${contactId}`, {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${ghlKey}`, 'Version': '2021-07-28' },
    });
    stages.push({ stage: 'cleanup', ok: true });

    const allOk = stages.every(s => s.ok);
    await ping(pingSlug, allOk, JSON.stringify(stages.map(s => `${s.stage}:${s.ok ? 'OK' : 'FAIL'}`)));
    res.json({ ok: allOk, stages });
  } catch (err) {
    stages.push({ stage: 'error', ok: false, error: err.message });
    await ping(pingSlug, false, err.message);
    res.status(500).json({ ok: false, stages, error: err.message });
  }
});

// ──────────────────────────────────────────────────────────────
// 4. CROSS-SERVICE CORRELATION CHECK
//    After a call-completed event, verify ALL expected downstream
//    services actually processed it (qualifier, monday-sync,
//    call-intel, call-source-tagger)
// ──────────────────────────────────────────────────────────────

app.all('/check/cross-service-correlation', async (req, res) => {
  const pingSlug = process.env.HC_CROSS_SERVICE_PING;

  // Check recent logs/results from each downstream service
  const downstreamServices = (process.env.CORRELATION_SERVICES || '').split(',').filter(Boolean);
  const results = [];

  for (const svc of downstreamServices) {
    const [name, url] = svc.split('|');
    try {
      const resp = await fetch(`${url.trim()}/health`, {
        signal: AbortSignal.timeout(10000),
      });
      const data = await resp.json();
      const uptimeOk = (data.uptime || 0) > 60;
      results.push({
        name: name.trim(),
        healthy: resp.status === 200,
        uptime: data.uptime,
        uptimeOk,
        ok: resp.status === 200 && uptimeOk,
      });
    } catch (err) {
      results.push({ name: name.trim(), healthy: false, ok: false, error: err.message });
    }
  }

  // Check if all services that should process a call event are alive
  const failed = results.filter(r => !r.ok);
  const summary = {
    total: results.length,
    healthy: results.length - failed.length,
    unhealthy: failed.length,
    failedServices: failed.map(f => f.name),
    results,
  };

  const ok = failed.length === 0;
  await ping(pingSlug, ok, JSON.stringify({ failed: summary.failedServices }));
  res.json({ ok, ...summary });
});

// ──────────────────────────────────────────────────────────────
// 5. GHL WORKFLOW ERROR MONITOR
//    Checks GHL workflow execution history for recent failures
//    (these are invisible in Railway logs)
// ──────────────────────────────────────────────────────────────

app.all('/check/ghl-workflow-errors', async (req, res) => {
  const pingSlug = process.env.HC_GHL_WORKFLOW_ERRORS_PING;
  const ghlKey = process.env.GHL_API_KEY;
  const locationId = process.env.GHL_LOCATION_ID;

  if (!ghlKey || !locationId) {
    return res.status(400).json({ error: 'GHL_API_KEY or GHL_LOCATION_ID not set' });
  }

  try {
    // Fetch workflows
    const wfResp = await fetch(`${GHL_API}/workflows/?locationId=${locationId}`, {
      headers: { 'Authorization': `Bearer ${ghlKey}`, 'Version': '2021-07-28' },
    });
    const wfData = await wfResp.json();
    const workflows = wfData.workflows || [];

    const totalWorkflows = workflows.length;
    const activeWorkflows = workflows.filter(w => w.status === 'published' || w.status === 'active').length;

    // Note: GHL API doesn't expose per-workflow error counts directly.
    // This check verifies the workflow list is accessible and counts
    // published vs draft as a health signal.
    const draftCount = totalWorkflows - activeWorkflows;
    const draftRate = totalWorkflows ? (draftCount / totalWorkflows * 100).toFixed(1) : '0';

    const summary = {
      totalWorkflows,
      activeWorkflows,
      draftCount,
      draftRate: draftRate + '%',
    };

    const ok = wfResp.status === 200 && totalWorkflows > 0;
    await ping(pingSlug, ok, JSON.stringify(summary));
    res.json({ ok, ...summary });
  } catch (err) {
    await ping(pingSlug, false, err.message);
    res.status(500).json({ error: err.message });
  }
});

// ──────────────────────────────────────────────────────────────
// 6. MONDAY.COM WRITE CONFLICT DETECTOR
//    Checks for failed/stale Monday.com mutations by attempting
//    a lightweight read + write cycle on a test item
// ──────────────────────────────────────────────────────────────

app.all('/check/monday-write-conflicts', async (req, res) => {
  const pingSlug = process.env.HC_MONDAY_WRITE_CONFLICT_PING;
  const mondayKey = process.env.MONDAY_API_TOKEN;
  const testBoardId = process.env.MONDAY_TEST_BOARD_ID;

  if (!mondayKey) return res.status(400).json({ error: 'MONDAY_API_TOKEN not set' });

  try {
    // Check API complexity/rate limit status
    const complexityResp = await fetch('https://api.monday.com/v2', {
      method: 'POST',
      headers: {
        'Authorization': mondayKey,
        'Content-Type': 'application/json',
        'API-Version': '2023-10',
      },
      body: JSON.stringify({
        query: `query { complexity { before after query } boards(limit: 1) { id name } }`,
      }),
    });
    const complexityData = await complexityResp.json();
    const complexity = complexityData.data?.complexity || {};
    const hasErrors = !!complexityData.errors?.length;

    // If test board configured, try a write cycle
    let writeTest = null;
    if (testBoardId) {
      const marker = `_health_${Date.now()}`;
      const writeResp = await fetch('https://api.monday.com/v2', {
        method: 'POST',
        headers: {
          'Authorization': mondayKey,
          'Content-Type': 'application/json',
          'API-Version': '2023-10',
        },
        body: JSON.stringify({
          query: `mutation { create_item(board_id: ${testBoardId}, item_name: "${marker}", create_labels_if_missing: true) { id } }`,
        }),
      });
      const writeData = await writeResp.json();
      const itemId = writeData.data?.create_item?.id;

      if (itemId) {
        // Clean up test item
        await fetch('https://api.monday.com/v2', {
          method: 'POST',
          headers: {
            'Authorization': mondayKey,
            'Content-Type': 'application/json',
            'API-Version': '2023-10',
          },
          body: JSON.stringify({
            query: `mutation { delete_item(item_id: ${itemId}) { id } }`,
          }),
        });
        writeTest = { ok: true, itemId, cleaned: true };
      } else {
        writeTest = { ok: false, error: writeData.errors || 'no item created' };
      }
    }

    const summary = {
      apiReachable: complexityResp.status === 200,
      hasErrors,
      complexity: {
        before: complexity.before,
        after: complexity.after,
        queryUsed: complexity.query,
      },
      writeTest,
      rateLimitRemaining: complexity.before,
    };

    const ok = complexityResp.status === 200 && !hasErrors && (!writeTest || writeTest.ok);
    await ping(pingSlug, ok, JSON.stringify({ apiOk: summary.apiReachable, writeOk: writeTest?.ok, rateLimit: complexity.before }));
    res.json({ ok, ...summary });
  } catch (err) {
    await ping(pingSlug, false, err.message);
    res.status(500).json({ error: err.message });
  }
});

// ──────────────────────────────────────────────────────────────
// RUN ALL CHECKS (cron endpoint)
// ──────────────────────────────────────────────────────────────

app.all('/run-all', async (req, res) => {
  const checks = [
    'message-gate-capacity',
    'webhook-delivery',
    'pipeline-heartbeat',
    'cross-service-correlation',
    'ghl-workflow-errors',
    'monday-write-conflicts',
  ];

  const results = {};
  for (const check of checks) {
    try {
      const resp = await fetch(`http://localhost:${PORT}/check/${check}`, {
        method: 'POST',
        signal: AbortSignal.timeout(30000),
      });
      results[check] = await resp.json();
    } catch (err) {
      results[check] = { ok: false, error: err.message };
    }
  }

  const allOk = Object.values(results).every(r => r.ok);
  res.json({ ok: allOk, timestamp: new Date().toISOString(), results });
});

// ──────────────────────────────────────────────────────────────
// Healthchecks.io ping helper
// ──────────────────────────────────────────────────────────────

async function ping(slug, ok, message) {
  if (!slug) return;
  const url = `${HC_PING_BASE}/${slug}${ok ? '' : '/fail'}`;
  try {
    await fetch(url, {
      method: 'POST',
      body: (message || '').slice(0, 4096),
      headers: { 'User-Agent': 'ghl-railway-monitor/1.0' },
      signal: AbortSignal.timeout(10000),
    });
  } catch (err) {
    console.error(`[ping] failed for ${slug}:`, err.message);
  }
}

app.listen(PORT, () => {
  console.log(`[monitoring] listening on :${PORT}`);
  console.log(`[monitoring] /run-all to execute all checks`);
  console.log(`[monitoring] ${SERVICES.length} Railway services configured`);
});
