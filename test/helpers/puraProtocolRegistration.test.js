const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

test("registers the Pura callback scheme even when the development scheme succeeds", () => {
  const main = fs.readFileSync(path.join(__dirname, "../../main.js"), "utf8");
  const start = main.indexOf("function registerMnemoProtocol() {");
  const end = main.indexOf("\n}", start) + 2;
  const calls = [];
  const context = {
    OAUTH_URL_SCHEMES: ["mnemo-dev", "mnemo"],
    registerSingleProtocol: (protocol) => {
      calls.push(protocol);
      return true;
    },
  };
  const result = vm.runInNewContext(`${main.slice(start, end)}\nregisterMnemoProtocol()`, context);
  assert.equal(result, true);
  assert.deepEqual(calls, ["mnemo-dev", "mnemo"]);
});
