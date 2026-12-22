const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");

async function processor(bufferSize = 8) {
  const { createMeetingPcmWorkletCode } = require("tsx/cjs/api").require(
    "../../src/utils/meetingPcmWorklet.ts",
    __filename
  );
  let Processor;
  class AudioWorkletProcessor {
    constructor() {
      this.messages = [];
      this.port = { postMessage: (data) => this.messages.push(data), onmessage: null };
    }
  }
  vm.runInNewContext(createMeetingPcmWorkletCode(bufferSize), {
    AudioWorkletProcessor,
    registerProcessor: (_name, implementation) => {
      Processor = implementation;
    },
    Int16Array,
  });
  return new Processor();
}

test("stereo audio present only on the right channel survives capture", async () => {
  const capture = await processor();
  capture.process([[new Float32Array(8), new Float32Array(8).fill(0.5)]]);
  assert.deepEqual([...new Int16Array(capture.messages[0])], Array(8).fill(8191));
});

test("stop sends the partial PCM buffer before acknowledging and emits no duplicates", async () => {
  const capture = await processor();
  capture.process([[new Float32Array(3).fill(0.5)]]);
  assert.equal(capture.messages.length, 0);
  capture.port.onmessage({ data: "stop" });
  assert.deepEqual([...new Int16Array(capture.messages[0])], [16383, 16383, 16383]);
  assert.equal(capture.messages[1].type, "stopped");
  capture.port.onmessage({ data: "stop" });
  assert.equal(capture.process([[new Float32Array(8).fill(1)]]), false);
  assert.equal(capture.messages.length, 2);
});

test("mono capture clamps PCM and resumes processing after a temporarily empty input", async () => {
  const capture = await processor(4);
  assert.equal(capture.process([[]]), true);
  capture.process([[Float32Array.from([-2, -0.5, 0.5, 2])]]);
  assert.deepEqual([...new Int16Array(capture.messages[0])], [-32768, -16384, 16383, 32767]);
});
