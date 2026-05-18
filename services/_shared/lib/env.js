// Environment variable validation helpers
function requireEnv(...keys) {
  const missing = keys.filter((k) => !process.env[k]);
  if (missing.length) {
    throw new Error(`Missing required env vars: ${missing.join(', ')}`);
  }
}

function optionalEnv(key, defaultValue) {
  return process.env[key] ?? defaultValue;
}

module.exports = { requireEnv, optionalEnv };
