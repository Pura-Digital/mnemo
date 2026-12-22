const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const {
  createMeetingBatchAudio,
  createMeetingBatchDrain,
} = require("../../src/helpers/meetingBatchAudio");
const { computeChunkStats, resolveMicChunkAction } = require("../../src/helpers/meetingMicGate");
const { downsample24kTo16k, pcm16ToWav } = require("../../src/utils/audioUtils");
const source = fs.readFileSync(require.resolve("../../src/helpers/ipcHandlers"), "utf8");
const section = source.slice(
  source.indexOf("    const transcribeLocalMeetingChunk ="),
  source.indexOf("    const dropMeetingMicDiarizationCapture =")
);
const speech = (ms) => {
  const buffer = Buffer.alloc(ms * 48);
  for (let i = 0; i < buffer.length; i += 2) buffer.writeInt16LE(5000, i);
  return buffer;
};

function harness(transcribe) {
  const finals = [];
  const context = {
    Buffer,
    createMeetingBatchDrain,
    downsample24kTo16k,
    pcm16ToWav,
    computeChunkStats,
    resolveMicChunkAction,
    meetingBatchGeneration: 1,
    meetingLocalBuffers: { system: createMeetingBatchAudio(), mic: createMeetingBatchAudio() },
    meetingLocalProvider: "pura",
    meetingLocalLanguage: null,
    meetingLocalWin: { isDestroyed: () => false, webContents: { send() {} } },
    puraInferenceMain: { transcribeAudioBuffer: transcribe },
    LOCAL_MEETING_CHUNK_INTERVAL_MS: 5000,
    meetingEchoLeakDetector: { isSystemSpeaking: () => false },
    shouldSuppressMicTranscriptSegment: () => ({ suppress: false }),
    shouldSkipDuplicateMicSegment: () => false,
    hasRiskyMicDuplicateProfile: () => false,
    removePendingMicFinalsFor: () => [],
    removeRacingMicEntriesFor: () => [],
    sendMeetingFinalSegment: (segment) => finals.push(segment),
    debugLogger: { debug() {}, error() {} },
  };
  vm.createContext(context);
  vm.runInContext(`${section}\nglobalThis.drain = transcribeAllLocalBuffers;`, context);
  return { context, finals };
}

test("real batch stop awaits a delayed response and transcribes the remaining capture once", async () => {
  let resolveInference;
  const inference = new Promise((resolve) => {
    resolveInference = resolve;
  });
  let began;
  const started = new Promise((resolve) => {
    began = resolve;
  });
  let calls = 0;
  const run = harness(async () => {
    if (++calls === 1) {
      began();
      await inference;
    }
    return { success: true, text: `phrase ${calls}` };
  });
  const audio = run.context.meetingLocalBuffers.mic;
  audio.push(speech(1000), 10000);
  audio.push(Buffer.alloc(600 * 48), 11000);
  const tick = run.context.drain();
  await started;
  audio.push(speech(800), 11600);
  const stopped = run.context.drain(true);
  assert.equal(stopped, tick);
  assert.equal(run.finals.length, 0);
  resolveInference();
  await stopped;
  assert.equal(calls, 2);
  assert.equal(run.finals.length, 2);
  assert.equal(run.finals[0].timestamp, 10000);
  assert.equal(run.finals[0].endTimestamp, 11600);
  assert.equal(run.finals[1].timestamp, 11600);
  assert.equal(run.finals[1].endTimestamp, 12400);
});

test("a response from a discarded session cannot publish into the next session", async () => {
  let release;
  let began;
  const started = new Promise((resolve) => {
    began = resolve;
  });
  const run = harness(async () => {
    began();
    await new Promise((resolve) => {
      release = resolve;
    });
    return { success: true, text: "stale transcript" };
  });
  run.context.meetingLocalBuffers.mic.push(speech(1000), 10000);
  const pending = run.context.drain(true);
  await started;
  run.context.meetingBatchGeneration += 1;
  run.context.meetingLocalBuffers = null;
  release();
  await pending;
  assert.equal(run.finals.length, 0);
});
