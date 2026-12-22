const { net } = require("electron");
const debugLogger = require("./debugLogger");
const puraTokenStore = require("./puraTokenStore");
const puraOAuthManager = require("./puraOAuthManager");

let clientPromise = null;
let refreshLock = Promise.resolve();

function createTokenStore() {
  return {
    async get() {
      return puraTokenStore.get();
    },
    async set(tokens) {
      puraTokenStore.set(tokens);
    },
    async withRefreshLock(operation) {
      const run = refreshLock.then(operation, operation);
      refreshLock = run.catch(() => {});
      return run;
    },
  };
}

async function getInferenceClient() {
  if (!puraOAuthManager.getConnectionState().connected) {
    return null;
  }
  if (!clientPromise) {
    clientPromise = (async () => {
      const { PuraInferenceClient } = await import("@pura-ai/sdk");
      const { clientId, apiBase } = puraOAuthManager.getPuraClientConfig();
      if (!clientId) return null;
      return new PuraInferenceClient({
        apiBase,
        clientId,
        store: createTokenStore(),
        fetch: (url, init = {}) =>
          net.fetch(url, {
            ...init,
            signal: init.signal
              ? AbortSignal.any([init.signal, AbortSignal.timeout(60_000)])
              : AbortSignal.timeout(60_000),
          }),
      });
    })();
  }
  return clientPromise;
}

function resetInferenceClient() {
  clientPromise = null;
}

puraTokenStore.subscribe(() => {
  resetInferenceClient();
});

function puraErrorToResult(error) {
  const code = error?.code || error?.message || "pura_inference_failed";
  if (code === "not_connected" || code === "weekly_limit_exceeded") {
    return { success: false, error: error.message || String(code), code };
  }
  return { success: false, error: error?.message || String(error), code };
}

async function transcribeAudioBuffer(buffer, opts = {}) {
  const client = await getInferenceClient();
  if (!client) {
    return { success: false, error: "Pura LLM not connected", code: "AUTH_REQUIRED" };
  }
  try {
    const mime = opts.mimeType || "audio/webm";
    const filename = opts.filename || (mime.includes("wav") ? "audio.wav" : "audio.webm");
    const file = new Blob([buffer], { type: mime });
    // Pura accepts ISO 639-1 hints only. The SDK stringifies null, so automatic
    // detection must omit language instead of sending "null" or "auto".
    const language =
      typeof opts.language === "string"
        ? opts.language.trim().toLowerCase().split(/[-_]/)[0]
        : undefined;
    const result = await client.transcribe({
      file,
      filename,
      language: /^[a-z]{2}$/.test(language || "") ? language : undefined,
      prompt: opts.prompt ?? undefined,
    });
    return {
      success: true,
      text: result.text || "",
      source: "pura",
      model: "pura-llm",
      sttProvider: "pura",
    };
  } catch (error) {
    debugLogger.error(
      "Pura transcription failed",
      { error: error?.message, code: error?.code },
      "pura"
    );
    return puraErrorToResult(error);
  }
}

function extractChatText(payload) {
  if (!payload || typeof payload !== "object") return "";
  if (typeof payload.text === "string") return payload.text;
  const choice = payload.choices?.[0];
  if (choice?.message?.content) return String(choice.message.content);
  if (typeof choice?.text === "string") return choice.text;
  const output = payload.output;
  if (Array.isArray(output)) {
    return output
      .flatMap((item) => item?.content || [])
      .map((part) => (typeof part?.text === "string" ? part.text : ""))
      .join("");
  }
  return "";
}

async function runChatCompletion(text, opts = {}) {
  const client = await getInferenceClient();
  if (!client) {
    return { success: false, error: "Pura LLM not connected", code: "AUTH_REQUIRED" };
  }
  try {
    const messages = [];
    if (opts.systemPrompt) {
      messages.push({ role: "system", content: opts.systemPrompt });
    } else if (opts.customPrompt) {
      messages.push({ role: "system", content: opts.customPrompt });
    }
    messages.push({ role: "user", content: text });
    const payload = await client.chat({ messages });
    const reply = extractChatText(payload);
    return {
      success: true,
      text: reply,
      model: "pura-llm",
      provider: "pura",
    };
  } catch (error) {
    debugLogger.error("Pura chat failed", { error: error?.message, code: error?.code }, "pura");
    return puraErrorToResult(error);
  }
}

function localPuraSttConfig() {
  return {
    success: true,
    dictation: { mode: "batch" },
    streamingProvider: null,
  };
}

function localPuraNoteRecordingConfig() {
  return {
    success: true,
    providers: [
      {
        id: "pura",
        name: "Pura LLM",
        models: [{ id: "default", name: "Pura LLM", default: true }],
      },
    ],
  };
}

module.exports = {
  getInferenceClient,
  resetInferenceClient,
  transcribeAudioBuffer,
  runChatCompletion,
  localPuraSttConfig,
  localPuraNoteRecordingConfig,
};
