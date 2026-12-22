// Kept outside the store so the exact processor used in the capture graph can
// be exercised with simulated stereo inputs and stop messages.
export const createMeetingPcmWorkletCode = (bufferSize: number) => `
const BUFFER_SIZE = ${bufferSize};
class MeetingPCMProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._buffer = new Int16Array(BUFFER_SIZE);
    this._offset = 0;
    this._stopped = false;
    this.port.onmessage = (event) => {
      if (event.data === "stop" && !this._stopped) {
        if (this._offset > 0) {
          const partial = this._buffer.slice(0, this._offset);
          this.port.postMessage(partial.buffer, [partial.buffer]);
          this._offset = 0;
        }
        this._stopped = true;
        // Port messages are ordered: the owner receives the tail before ack.
        this.port.postMessage({ type: "stopped" });
      }
    };
  }
  process(inputs) {
    if (this._stopped) return false;
    const channels = inputs[0];
    if (!channels?.length || !channels[0]?.length) return true;
    for (let i = 0; i < channels[0].length; i++) {
      let mono = 0;
      for (const channel of channels) mono += channel[i] || 0;
      const s = Math.max(-1, Math.min(1, mono / channels.length));
      this._buffer[this._offset++] = s < 0 ? s * 0x8000 : s * 0x7fff;
      if (this._offset >= BUFFER_SIZE) {
        this.port.postMessage(this._buffer.buffer, [this._buffer.buffer]);
        this._buffer = new Int16Array(BUFFER_SIZE);
        this._offset = 0;
      }
    }
    return true;
  }
}
registerProcessor("meeting-pcm-processor", MeetingPCMProcessor);
`;
