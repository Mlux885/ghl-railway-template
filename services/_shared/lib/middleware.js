// Shared Express middleware — request logging + error handling

const SKIP_LOG_PATHS = new Set(['/health', '/healthz']);

/**
 * Request logger middleware.
 * Logs method, path, status, response time, and GHL webhook fields (contactId, type) when present.
 * Skips /health and /healthz to reduce noise.
 *
 * @param {string} serviceName - Prefix for log lines, e.g. "call-intel"
 * @returns {Function} Express middleware
 */
function requestLogger(serviceName) {
  return (req, res, next) => {
    if (SKIP_LOG_PATHS.has(req.path)) return next();

    const start = Date.now();

    const originalEnd = res.end;
    res.end = function (...args) {
      const duration = Date.now() - start;
      let line = `[${serviceName}] ${req.method} ${req.path} ${res.statusCode} ${duration}ms`;

      if (req.method === 'POST' || req.method === 'PUT') {
        const { contactId, type } = req.body || {};
        if (contactId) line += ` contactId=${contactId}`;
        if (type) line += ` type=${type}`;
      }

      console.log(line);
      originalEnd.apply(res, args);
    };

    next();
  };
}

/**
 * Error-handling middleware.
 * Logs the error with stack trace, returns 500 JSON, and optionally posts to Slack.
 *
 * @param {string} serviceName - Prefix for log lines
 * @returns {Function} Express error-handling middleware (4 args)
 */
function errorHandler(serviceName) {
  return (err, req, res, _next) => {
    console.error(`[${serviceName}] ERROR ${req.method} ${req.path}:`, err.stack || err);

    res.status(500).json({ error: err.message });

    const slackUrl = process.env.SLACK_WEBHOOK_URL;
    if (slackUrl) {
      const text = `[${serviceName}] ${req.method} ${req.path}\n\`\`\`${err.stack || err.message}\`\`\``;
      fetch(slackUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      }).catch(() => {});
    }
  };
}

module.exports = { requestLogger, errorHandler };
