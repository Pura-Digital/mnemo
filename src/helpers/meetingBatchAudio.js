const {
  computeChunkStats,
  MEETING_MIC_SILENCE_RMS,
  MEETING_MIC_SILENCE_PEAK,
} = require("./meetingMicGate");

// PCM16 mono at 24 kHz. Frame boundaries are independent of stdout/IPC packet
// boundaries. Keep short context around speech, and cut on pauses when possible.
function createMeetingBatchAudio({
  now = Date.now,
  maxSegmentMs = 12000,
  pauseMs = 600,
  preRollMs = 200,
  minSpeechMs = 120,
  maxQueuedMs = 90000,
  onOverflow = () => {},
} = {}) {
  const bytesPerMs = 48;
  const frameBytes = 960; // 20 ms
  const queue = [];
  let queuedBytes = 0;
  let pending = Buffer.alloc(0);
  let pendingAt = null;
  let cursor = null;
  let preRoll = [];
  let frames = [];
  let startedAt = null;
  let speechMs = 0;
  let silenceMs = 0;
  let durationMs = 0;

  const finish = () => {
    if (speechMs >= minSpeechMs) {
      const pcm = Buffer.concat(frames);
      queue.push({ pcm, startedAt, endedAt: startedAt + pcm.length / bytesPerMs });
      queuedBytes += pcm.length;
      let droppedMs = 0;
      while (queuedBytes > maxQueuedMs * bytesPerMs && queue.length > 0) {
        const dropped = queue.shift();
        queuedBytes -= dropped.pcm.length;
        droppedMs += dropped.pcm.length / bytesPerMs;
      }
      if (droppedMs) onOverflow({ droppedMs });
    }
    frames = [];
    startedAt = null;
    speechMs = 0;
    silenceMs = 0;
    durationMs = 0;
  };

  const frame = (pcm, at) => {
    const ms = pcm.length / bytesPerMs;
    const { rms, peak } = computeChunkStats(pcm);
    const audible = rms >= MEETING_MIC_SILENCE_RMS || peak >= MEETING_MIC_SILENCE_PEAK;
    if (startedAt === null && !audible) {
      preRoll.push({ pcm, at });
      while (preRoll.length * 20 > preRollMs) preRoll.shift();
      return;
    }
    if (startedAt === null) {
      startedAt = preRoll[0]?.at ?? at;
      frames = preRoll.map((part) => part.pcm);
      durationMs = frames.reduce((total, part) => total + part.length / bytesPerMs, 0);
      preRoll = [];
    }
    frames.push(pcm);
    durationMs += ms;
    speechMs += audible ? ms : 0;
    silenceMs = audible ? 0 : silenceMs + ms;
    if (silenceMs >= pauseMs || durationMs >= maxSegmentMs) finish();
  };

  return {
    push(buffer, capturedAt = null) {
      if (!buffer.length) return;
      const at = Number.isFinite(capturedAt)
        ? capturedAt
        : Math.max(cursor ?? -Infinity, now() - buffer.length / bytesPerMs);
      // Explicit capture recovery/gating gaps must not join unrelated phrases.
      if (cursor !== null && at - cursor > 200) this.flush();
      pendingAt ??= at;
      pending = Buffer.concat([pending, buffer]);
      let offset = 0;
      while (pending.length - offset >= frameBytes) {
        // Copy: retaining a view would retain an arbitrarily large pipe read.
        frame(Buffer.from(pending.subarray(offset, offset + frameBytes)), pendingAt);
        pendingAt += 20;
        offset += frameBytes;
      }
      pending = Buffer.from(pending.subarray(offset));
      cursor = at + buffer.length / bytesPerMs;
      if (!pending.length) pendingAt = null;
    },
    flush() {
      const evenLength = pending.length - (pending.length % 2);
      if (evenLength) frame(Buffer.from(pending.subarray(0, evenLength)), pendingAt);
      pending = Buffer.alloc(0);
      pendingAt = null;
      finish();
      preRoll = [];
    },
    take() {
      const segment = queue.shift();
      if (segment) queuedBytes -= segment.pcm.length;
      return segment;
    },
  };
}

// Every caller, including stop, awaits the same work. Stop can request one
// final pass while an earlier pass is suspended on network/local inference.
function createMeetingBatchDrain(run) {
  let inFlight = null;
  let flushRequested = false;
  return function drain(flush = false) {
    flushRequested ||= flush;
    if (inFlight) return inFlight;
    inFlight = Promise.resolve()
      .then(async () => {
        do {
          const shouldFlush = flushRequested;
          flushRequested = false;
          await run(shouldFlush);
        } while (flushRequested);
      })
      .finally(() => {
        inFlight = null;
      });
    return inFlight;
  };
}

module.exports = { createMeetingBatchAudio, createMeetingBatchDrain };
