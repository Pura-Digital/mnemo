const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { resolveCloudApiUrl } = require("../../src/helpers/cloudApiUrl");

describe("resolveCloudApiUrl", () => {
  const saved = {};

  beforeEach(() => {
    for (const key of [
      "CLOUD_API_URL",
      "VITE_CLOUD_API_URL",
      "OPENWHISPR_API_URL",
      "VITE_OPENWHISPR_API_URL",
    ]) {
      saved[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it("returns empty when unset", () => {
    assert.equal(resolveCloudApiUrl({}), "");
  });

  it("prefers VITE_CLOUD_API_URL from runtime env", () => {
    assert.equal(
      resolveCloudApiUrl({ VITE_CLOUD_API_URL: "https://api.example.test/" }),
      "https://api.example.test"
    );
  });

  it("supports legacy OpenWhispr env names", () => {
    process.env.VITE_OPENWHISPR_API_URL = "https://legacy.test";
    assert.equal(resolveCloudApiUrl({}), "https://legacy.test");
  });
});
