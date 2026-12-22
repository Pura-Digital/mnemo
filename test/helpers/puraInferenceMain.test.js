const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

const requests = [];
const originalLoad = Module._load;
Module._load = function (id, parent, isMain) {
  if (parent?.filename.endsWith("/puraInferenceMain.js")) {
    if (id === "electron") {
      return {
        net: {
          async fetch(url, init) {
            // Exercise the real SDK's multipart serialization and Pura's field
            // constraints, including null being stringified by the SDK.
            const form = await new Request(url, init).formData();
            requests.push(form);
            const language = form.get("language");
            if (language !== null && !/^[a-z]{2}$/.test(language)) {
              return Response.json({ detail: "invalid_transcription_form" }, { status: 422 });
            }
            return Response.json({ text: "Ciao" });
          },
        },
      };
    }
    if (id === "./puraTokenStore") {
      return {
        get: () => ({ access_token: "test", expires_at: Date.now() + 3600000 }),
        subscribe() {},
      };
    }
    if (id === "./puraOAuthManager") {
      return {
        getConnectionState: () => ({ connected: true }),
        getPuraClientConfig: () => ({ clientId: "test", apiBase: "https://pura.test/v1" }),
      };
    }
    if (id === "./debugLogger") return { error() {} };
  }
  return originalLoad.call(this, id, parent, isMain);
};
const { transcribeAudioBuffer } = require("../../src/helpers/puraInferenceMain");
Module._load = originalLoad;

for (const [language, expected] of [
  [undefined, null],
  [null, null],
  ["auto", null],
  ["", null],
  ["it", "it"],
  ["it-IT", "it"],
  [" EN_us ", "en"],
]) {
  test(`Pura multipart language ${JSON.stringify(language)} becomes ${JSON.stringify(expected)}`, async () => {
    const audio = Buffer.from("RIFF-test-audio");
    const result = await transcribeAudioBuffer(audio, {
      mimeType: "audio/wav",
      filename: "audio.wav",
      language,
      prompt: null,
    });
    assert.equal(result.success, true);
    assert.equal(result.text, "Ciao");
    const form = requests.at(-1);
    assert.equal(form.get("language"), expected);
    assert.equal(form.has("prompt"), false);
    const file = form.get("file");
    assert.equal(file.name, "audio.wav");
    assert.equal(file.type, "audio/wav");
    assert.deepEqual(Buffer.from(await file.arrayBuffer()), audio);
  });
}
