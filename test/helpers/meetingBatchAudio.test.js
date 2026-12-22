const test = require("node:test");
const assert = require("node:assert/strict");
const {
  createMeetingBatchAudio,
  createMeetingBatchDrain,
} = require("../../src/helpers/meetingBatchAudio");

const pcm = (ms, amplitude = 0) => {
  const buffer = Buffer.alloc(ms * 48);
  for (let i = 0; i < buffer.length; i += 2) buffer.writeInt16LE(amplitude, i);
  return buffer;
};
const deferred = () => {
  let resolve;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
};

test("silence and isolated clicks do not create transcription requests", () => {
  const audio = createMeetingBatchAudio();
  audio.push(pcm(10000), 0);
  audio.push(pcm(20, 16000), 10000);
  audio.push(pcm(10000), 10020);
  audio.flush();
  assert.equal(audio.take(), undefined);
});

test("a pause emits speech with pre-roll and capture timestamps", () => {
  const audio = createMeetingBatchAudio();
  audio.push(pcm(1000), 10000);
  audio.push(pcm(1400, 3000), 11000);
  assert.equal(audio.take(), undefined);
  audio.push(pcm(600), 12400);
  const segment = audio.take();
  assert.equal(segment.startedAt, 10800);
  assert.equal(segment.endedAt, 13000);
  assert.deepEqual(segment.pcm, Buffer.concat([pcm(200), pcm(1400, 3000), pcm(600)]));
  assert.equal(audio.take(), undefined);
});

test("continuous speech is bounded and preserves every sample across cuts", () => {
  const audio = createMeetingBatchAudio();
  const speech = pcm(28000, 3000);
  audio.push(speech, 500);
  audio.flush();
  const segments = [audio.take(), audio.take(), audio.take()];
  assert.deepEqual(
    segments.map((part) => part.pcm.length / 48),
    [12000, 12000, 4000]
  );
  assert.deepEqual(
    segments.map((part) => part.startedAt),
    [500, 12500, 24500]
  );
  assert.deepEqual(Buffer.concat(segments.map((part) => part.pcm)), speech);
});

test("arbitrary pipe splits, including split samples, preserve PCM and times", () => {
  const audio = createMeetingBatchAudio({ now: () => 1000 });
  const speech = pcm(731, 3000);
  audio.push(speech.subarray(0, 1), 1000);
  audio.push(speech.subarray(1, 501), 1000 + 1 / 48);
  audio.push(speech.subarray(501), 1000 + 501 / 48);
  audio.flush();
  const segment = audio.take();
  assert.equal(segment.startedAt, 1000);
  assert.equal(segment.endedAt, 1731);
  assert.deepEqual(segment.pcm, speech);
});

test("capture gaps split utterances instead of shifting or joining them", () => {
  const audio = createMeetingBatchAudio();
  audio.push(pcm(1000, 3000), 1000);
  audio.push(pcm(1000, 3000), 7000);
  audio.flush();
  assert.equal(audio.take().startedAt, 1000);
  assert.equal(audio.take().startedAt, 7000);
});

test("backlog has a memory bound and reports dropped duration", () => {
  const overflow = [];
  const audio = createMeetingBatchAudio({
    maxQueuedMs: 24000,
    onOverflow: (event) => overflow.push(event),
  });
  audio.push(pcm(60000, 3000), 0);
  let total = 0;
  let part;
  while ((part = audio.take())) total += part.pcm.length / 48;
  assert.equal(total, 24000);
  assert.equal(
    overflow.reduce((sum, event) => sum + event.droppedMs, 0),
    36000
  );
});

test("stop waits for in-flight inference and flushes audio captured during it", async () => {
  const inference = deferred();
  const began = deferred();
  const seen = [];
  const drain = createMeetingBatchDrain(async (flush) => {
    seen.push(flush);
    if (seen.length === 1) {
      began.resolve();
      await inference.promise;
    }
  });
  const tick = drain();
  await began.promise;
  const stop = drain(true);
  assert.equal(stop, tick);
  let stopped = false;
  stop.then(() => {
    stopped = true;
  });
  await Promise.resolve();
  assert.equal(stopped, false);
  inference.resolve();
  await stop;
  assert.deepEqual(seen, [false, true]);
  await drain();
  assert.deepEqual(seen, [false, true, false]);
});

test("a failed drain releases the lock for the next pass", async () => {
  let calls = 0;
  const drain = createMeetingBatchDrain(async () => {
    if (++calls === 1) throw new Error("failed");
  });
  await assert.rejects(drain(), /failed/);
  await drain(true);
  assert.equal(calls, 2);
});
