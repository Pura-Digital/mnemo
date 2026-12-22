const path = require("path");
const fs = require("fs");

function readRuntimeEnv() {
  const envPath = path.join(__dirname, "..", "dist", "runtime-env.json");
  try {
    if (fs.existsSync(envPath)) {
      return JSON.parse(fs.readFileSync(envPath, "utf8"));
    }
  } catch {}
  return {};
}

function normalizeApiUrl(raw) {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim().replace(/\/+$/, "");
  return trimmed;
}

/**
 * Resolve the Mnemo cloud API base URL for the main process.
 * @param {Record<string, string>} [runtimeEnv]
 */
function resolveCloudApiUrl(runtimeEnv = readRuntimeEnv()) {
  const candidates = [
    process.env.CLOUD_API_URL,
    process.env.VITE_CLOUD_API_URL,
    runtimeEnv.VITE_CLOUD_API_URL,
    process.env.OPENWHISPR_API_URL,
    process.env.VITE_OPENWHISPR_API_URL,
    runtimeEnv.VITE_OPENWHISPR_API_URL,
  ];
  for (const raw of candidates) {
    const url = normalizeApiUrl(raw);
    if (url) return url;
  }
  return "";
}

module.exports = {
  readRuntimeEnv,
  resolveCloudApiUrl,
};
