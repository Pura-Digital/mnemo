import type { TranscriptSegment } from "../stores/meetingRecordingStore";

// The final transcript is persisted from the store's stop path, not from a
// notes-view effect: a recording can stop without the user driving it
// (auto-end, owner loss) while another view is open, and any persistence keyed
// to a mounted editor would silently drop the tail since the last periodic
// save. Delayed diarization results are handled by the store's #1495 listener.
//
// Persist a snapshot before awaiting main-side stop, which can take seconds.
// The note editor switches to this stored transcript as isRecording flips.
// After capture and inference drain, persist any final segments that arrived.
export async function persistFinalTranscriptAroundStop<T>({
  segments,
  serializeSegments,
  persist,
  stop,
  fallbackTranscript,
  getFinalSegments,
}: {
  segments: TranscriptSegment[];
  serializeSegments: (segments: TranscriptSegment[]) => string;
  persist: (transcript: string) => Promise<void>;
  stop: () => Promise<T>;
  fallbackTranscript: () => string;
  getFinalSegments?: () => TranscriptSegment[];
}): Promise<T> {
  const initialTranscript = segments.length > 0 ? serializeSegments(segments) : "";
  const segmentWrite = initialTranscript ? persist(initialTranscript) : null;

  const result = await stop();

  if (segmentWrite) {
    await segmentWrite;
  }
  const finalSegments = getFinalSegments?.();
  const finalTranscript = finalSegments?.length ? serializeSegments(finalSegments) : "";
  if (finalTranscript && finalTranscript !== initialTranscript) {
    await persist(finalTranscript);
  } else if (!segmentWrite) {
    const fallback = fallbackTranscript();
    if (fallback) await persist(fallback);
  }
  return result;
}
