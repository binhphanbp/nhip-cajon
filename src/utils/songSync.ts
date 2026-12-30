import type { TimeSignature } from "../types/cajon.ts";

export interface MediaClockAnchor {
  mediaSec: number;
  audioCtxSec: number;
  playbackRate: number;
}

export interface SongGridPosition {
  /** Chỉ số bước tích lũy tính từ mốc phách 1 (có thể âm trước mốc phách 1) */
  absoluteStep: number;
  /** Bước trong ô nhịp hiện tại [0 .. stepsPerBar - 1] */
  stepInBar: number;
  /** Số thứ tự ô nhịp (>= 1) */
  barNumber: number;
  /** Chỉ số ô nhịp 0-based dùng cho 3+1 Fill */
  barIndex: number;
  /** Thời điểm (giây trên timeline nhạc) của bước này */
  stepMediaSec: number;
}

export function getStepDurationInSongSec(bpm: number, timeSignature: TimeSignature): number {
  const safeBpm = Math.max(40, Math.min(180, bpm));
  return timeSignature === "6/8" ? 60 / (safeBpm * 6) : 60 / (safeBpm * 4);
}

/**
 * Ước lượng thời gian nhạc mượt theo đồng hồ AudioContext, tự bám theo mẫu đo từ YouTube/HTML5 Audio:
 * - Sai lệch < 140ms: kéo mượt 25% để tránh giật nấc khi YouTube API trả mẫu rời rạc ~150ms.
 * - Sai lệch >= 140ms (tua -5s/+5s, lặp A-B, buffer mạng): bám tức thì về vị trí mới.
 */
export function updateSmoothedMediaAnchor(
  prev: MediaClockAnchor | null,
  observedMediaSec: number,
  audioCtxSec: number,
  playbackRate: number
): { anchor: MediaClockAnchor; jumped: boolean } {
  const safeRate = Math.max(0.25, Math.min(2, playbackRate || 1));
  if (!prev || Math.abs(prev.playbackRate - safeRate) > 0.001) {
    return {
      anchor: { mediaSec: observedMediaSec, audioCtxSec, playbackRate: safeRate },
      jumped: true,
    };
  }

  const predicted = prev.mediaSec + (audioCtxSec - prev.audioCtxSec) * safeRate;
  const diff = observedMediaSec - predicted;

  if (Math.abs(diff) >= 0.14) {
    return {
      anchor: { mediaSec: observedMediaSec, audioCtxSec, playbackRate: safeRate },
      jumped: true,
    };
  }

  const blended = predicted + diff * 0.25;
  return {
    anchor: { mediaSec: blended, audioCtxSec, playbackRate: safeRate },
    jumped: false,
  };
}

export function readSmoothedMediaSec(anchor: MediaClockAnchor, audioCtxSec: number): number {
  return Math.max(0, anchor.mediaSec + (audioCtxSec - anchor.audioCtxSec) * anchor.playbackRate);
}

/**
 * Tính bước kế tiếp cần lên lịch phát sao cho trống mẫu khóa pha tuyệt đối với mốc phách 1 (beatOffsetSec)
 * và tự co giãn theo tốc độ phát nhạc (0.75x / 0.85x / 1x / 1.15x).
 */
export function getSongGridPositionForStep(
  absoluteStep: number,
  beatOffsetSec: number,
  bpm: number,
  timeSignature: TimeSignature,
  stepsPerBar: number
): SongGridPosition {
  const stepDur = getStepDurationInSongSec(bpm, timeSignature);
  const stepInBar = ((absoluteStep % stepsPerBar) + stepsPerBar) % stepsPerBar;
  const barZero = Math.floor(absoluteStep / stepsPerBar);
  const barIndex = ((barZero % 4) + 4) % 4;
  return {
    absoluteStep,
    stepInBar,
    barNumber: Math.max(1, barZero + 1),
    barIndex,
    stepMediaSec: beatOffsetSec + absoluteStep * stepDur,
  };
}

export function getNextAbsoluteStepAtMediaTime(
  mediaSec: number,
  beatOffsetSec: number,
  bpm: number,
  timeSignature: TimeSignature
): number {
  const stepDur = getStepDurationInSongSec(bpm, timeSignature);
  const exact = (mediaSec - beatOffsetSec) / stepDur;
  // Nếu sát mốc bước hiện tại trong vòng 40ms (bù chu kỳ quét 25ms + render) thì cho đánh ngay bước đó, tránh hụt Phách 1
  const nearest = Math.round(exact);
  if (Math.abs(exact - nearest) * stepDur <= 0.04) {
    return nearest;
  }
  return Math.ceil(exact);
}

export function mediaSecToAudioCtxTime(
  targetMediaSec: number,
  anchor: MediaClockAnchor
): number {
  const deltaMedia = targetMediaSec - anchor.mediaSec;
  return anchor.audioCtxSec + deltaMedia / anchor.playbackRate;
}

export function formatBeatOffsetClock(offsetSec: number): string {
  const safe = Math.max(0, Number.isFinite(offsetSec) ? offsetSec : 0);
  const mins = Math.floor(safe / 60);
  const secs = safe - mins * 60;
  return `${String(mins).padStart(2, "0")}:${secs < 10 ? "0" : ""}${secs.toFixed(2)}`;
}
