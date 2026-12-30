import type { CajonZoneId } from "../audio/cajonAudio.ts";
import type { StepCell } from "../types/cajon.ts";

export type TimingGrade = "perfect" | "early" | "late" | "wrong-zone" | "off";

export interface ExpectedHitTarget {
  id: string;
  time: number;
  step: number;
  needsBass: boolean;
  needsSnare: boolean;
  needsGhost: boolean;
  matched: boolean;
  matchedBass?: boolean;
  matchedSnare?: boolean;
  matchedGhost?: boolean;
}

export interface HitEvaluation {
  grade: TimingGrade;
  offsetMs: number | null;
  matchedTargetId: string | null;
  label: string;
}

export function getZoneFamily(zone: CajonZoneId): "bass" | "snare" | "ghost" {
  if (zone === "bass" || zone === "tone") return "bass";
  if (
    zone === "ghost-l" ||
    zone === "ghost-r" ||
    zone === "hihat-closed" ||
    zone === "hihat-open" ||
    zone === "hihat-pedal"
  ) {
    return "ghost";
  }
  return "snare";
}

export function doesZoneMatchTarget(zone: CajonZoneId, target: ExpectedHitTarget): boolean {
  const family = getZoneFamily(zone);
  if (family === "bass" && target.needsBass && !target.matchedBass) return true;
  if (family === "snare" && target.needsSnare && !target.matchedSnare) return true;
  if (family === "ghost" && target.needsGhost && !target.matchedGhost) return true;
  // Cho phép Open Tone khớp nhẹ khi đánh bass hoặc ghost còn chưa khớp
  if (
    zone === "tone" &&
    ((target.needsBass && !target.matchedBass) || (target.needsGhost && !target.matchedGhost))
  ) {
    return true;
  }
  return false;
}

/**
 * Đánh dấu đã khớp từng lớp âm (Bass / Snare / Ghost) để cú đánh đôi B+S (Disco, Bossa)
 * nhận đủ cả hai tay mà không bị báo sai phách ở tay thứ hai.
 */
export function markTargetVoiceMatched(target: ExpectedHitTarget, zone: CajonZoneId): void {
  const family = getZoneFamily(zone);
  if (family === "bass" && target.needsBass && !target.matchedBass) {
    target.matchedBass = true;
  } else if (family === "snare" && target.needsSnare && !target.matchedSnare) {
    target.matchedSnare = true;
  } else if (family === "ghost" && target.needsGhost && !target.matchedGhost) {
    target.matchedGhost = true;
  } else if (zone === "tone" && target.needsGhost && !target.matchedGhost) {
    target.matchedGhost = true;
  }

  const allDone =
    (!target.needsBass || Boolean(target.matchedBass)) &&
    (!target.needsSnare || Boolean(target.matchedSnare)) &&
    (!target.needsGhost || Boolean(target.matchedGhost));
  if (allDone) {
    target.matched = true;
  }
}

/**
 * Chấm độ chuẩn nhịp của 1 cú gõ trên trống ảo so với hàng đợi các phách chuẩn của điệu Coro.
 * - <= 38ms: Chuẩn nhịp
 * - 39..85ms: Hơi sớm (Rush) / Hơi trễ (Drag)
 * - > 85ms hoặc gõ khác vùng trống: Lệch nhịp / Sai vùng
 */
export function evaluateHitTiming(
  hitTimeSec: number,
  zone: CajonZoneId,
  targets: ExpectedHitTarget[],
  captureWindowMs = 145
): HitEvaluation {
  const windowSec = captureWindowMs / 1000;
  let bestAny: { target: ExpectedHitTarget; absDiff: number; diffSec: number } | null = null;
  let bestMatchedZone: { target: ExpectedHitTarget; absDiff: number; diffSec: number } | null = null;

  for (const target of targets) {
    if (target.matched) continue;
    const diffSec = hitTimeSec - target.time;
    const absDiff = Math.abs(diffSec);
    if (absDiff > windowSec) continue;

    if (!bestAny || absDiff < bestAny.absDiff) {
      bestAny = { target, absDiff, diffSec };
    }
    if (doesZoneMatchTarget(zone, target)) {
      if (!bestMatchedZone || absDiff < bestMatchedZone.absDiff) {
        bestMatchedZone = { target, absDiff, diffSec };
      }
    }
  }

  if (bestMatchedZone) {
    const offsetMs = Math.round(bestMatchedZone.diffSec * 1000);
    const absMs = Math.abs(offsetMs);
    if (absMs <= 38) {
      return {
        grade: "perfect",
        offsetMs,
        matchedTargetId: bestMatchedZone.target.id,
        label: absMs <= 12 ? "Rất chắc nhịp" : `Chuẩn nhịp (${offsetMs >= 0 ? "+" : ""}${offsetMs}ms)`,
      };
    }
    if (absMs <= 85) {
      return {
        grade: offsetMs < 0 ? "early" : "late",
        offsetMs,
        matchedTargetId: bestMatchedZone.target.id,
        label: offsetMs < 0 ? `Hơi sớm (${offsetMs}ms)` : `Hơi trễ (+${offsetMs}ms)`,
      };
    }
    return {
      grade: "off",
      offsetMs,
      matchedTargetId: bestMatchedZone.target.id,
      label: offsetMs < 0 ? `Quá sớm (${offsetMs}ms)` : `Quá trễ (+${offsetMs}ms)`,
    };
  }

  if (bestAny) {
    const offsetMs = Math.round(bestAny.diffSec * 1000);
    return {
      grade: "wrong-zone",
      offsetMs,
      matchedTargetId: null,
      label: "Đúng phách nhưng khác vùng trống",
    };
  }

  return {
    grade: "off",
    offsetMs: null,
    matchedTargetId: null,
    label: "Gõ ngoài phách của điệu mẫu",
  };
}

export function getSuggestedZonesForCell(cell: StepCell | undefined): CajonZoneId[] {
  if (!cell) return [];
  const zones: CajonZoneId[] = [];
  if (cell.bass > 0) zones.push("bass");
  if (cell.snare > 0) {
    zones.push(cell.hand === "R" ? "snare-r" : "snare-l");
  }
  if (cell.ghost > 0) {
    zones.push(cell.hand === "R" ? "ghost-r" : "ghost-l");
  }
  return zones;
}

export function summarizeTimingTendency(offsetsMs: number[]): {
  avgMs: number;
  label: string;
  tone: "neutral" | "success" | "warning";
} {
  if (offsetsMs.length < 4) {
    return {
      avgMs: 0,
      label: "Gõ ít nhất 4 phách để phân tích xu hướng tay",
      tone: "neutral",
    };
  }
  const avgMs = Math.round(offsetsMs.reduce((sum, v) => sum + v, 0) / offsetsMs.length);
  if (avgMs <= -22) {
    return {
      avgMs,
      label: `Đang hơi chạy nhịp (${avgMs}ms) · Thả lỏng tay, bám tiếng Click`,
      tone: "warning",
    };
  }
  if (avgMs >= 22) {
    return {
      avgMs,
      label: `Đang hơi rớt nhịp (+${avgMs}ms) · Chuẩn bị tay sớm hơn một chút`,
      tone: "warning",
    };
  }
  return {
    avgMs,
    label: `Đồng hồ nhịp vững (lệch TB ${avgMs >= 0 ? "+" : ""}${avgMs}ms)`,
    tone: "success",
  };
}

/**
 * Tính lực gõ tự nhiên (0.72..1.08) dựa theo khoảng cách từ tâm vùng trống khi chạm chuột/cảm ứng.
 */
export function computeSpatialVelocity(
  clientX: number,
  clientY: number,
  rect: Pick<DOMRect, "left" | "top" | "width" | "height">,
  baseVelocity = 1
): number {
  if (rect.width <= 0 || rect.height <= 0) return baseVelocity;
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const nx = Math.min(1, Math.abs(clientX - cx) / (rect.width / 2));
  const ny = Math.min(1, Math.abs(clientY - cy) / (rect.height / 2));
  const dist = Math.min(1, Math.hypot(nx, ny));
  const factor = 1.06 - dist * 0.28;
  return Math.max(0.45, Math.min(1.2, baseVelocity * factor));
}
