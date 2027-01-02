import { useEffect, useMemo, useRef, useState } from "react";
import type { CajonBodySeries, CajonWoodModel, CajonZoneId } from "../audio/cajonAudio";
import coroS01WalnutImg from "../assets/coro/coro-s01-walnut.jpg";
import coroS03OframImg from "../assets/coro/coro-s03-ofram.jpg";
import coroS04MahoganiImg from "../assets/coro/coro-s04-mahogani.jpg";
import coroR01WalnutImg from "../assets/coro/coro-r01-walnut.jpg";
import coroR03OframImg from "../assets/coro/coro-r03-ofram.jpg";
import coroR04MahoganiImg from "../assets/coro/coro-r04-mahogani.jpg";
import { cn } from "./ui/Button";

export type CoroWoodSeries = CajonWoodModel;

export interface DrumImpact {
  id: number;
  zone: CajonZoneId;
  xPct: number;
  yPct: number;
  label: string;
  velocityPct: number;
  createdAt: number;
}

interface CoroCajonDrumProps {
  bodySeries: CajonBodySeries;
  woodSeries: CoroWoodSeries;
  snareTensionPct: number;
  heelMuted: boolean;
  showZoneMap: boolean;
  showKeyHints: boolean;
  showSnareXray: boolean;
  activeZones: Partial<Record<CajonZoneId, number>>;
  guidedZones: Set<CajonZoneId>;
  impacts: DrumImpact[];
  onStrikeZone: (
    zone: CajonZoneId,
    coords: { xPct: number; yPct: number; velocityScale: number }
  ) => void;
  onMisplacedLowerTap?: () => void;
  onToggleHeel: () => void;
}

const CORO_PHOTO_MAP: Record<
  CajonBodySeries,
  Record<CoroWoodSeries, { src: string; alt: string }>
> = {
  "s-series": {
    walnut: {
      src: coroS01WalnutImg,
      alt: "Trống Coro Cajon S-01 Satin Walnut cửa trước lỗ thoát âm mặt trước và thùng gỗ bạch dương",
    },
    ofram: {
      src: coroS03OframImg,
      alt: "Trống Coro Cajon S-03 Ofram cửa trước lỗ thoát âm mặt trước vân gỗ vàng tự nhiên",
    },
    mahogani: {
      src: coroS04MahoganiImg,
      alt: "Trống Coro Cajon S-04 Mahogani cửa trước lỗ thoát âm mặt trước màu đỏ gụ",
    },
  },
  "r-series": {
    walnut: {
      src: coroR01WalnutImg,
      alt: "Trống Coro Cajon R-01 Satin Walnut mặt gỗ óc chó vân dọc và thùng gỗ bạch dương",
    },
    ofram: {
      src: coroR03OframImg,
      alt: "Trống Coro Cajon R-03 Ofram mặt gỗ vân vàng tự nhiên và thùng gỗ bạch dương",
    },
    mahogani: {
      src: coroR04MahoganiImg,
      alt: "Trống Coro Cajon R-04 Mahogani mặt gỗ đỏ gụ bóng mờ và thùng gỗ bạch dương",
    },
  },
};

/**
 * Tọa độ chuẩn kỹ thuật Coro Cajon trên khung 700x980 (%):
 * - Sát mép trên & 2 góc trên (y=19%): Hi-Hat đầu ngón tay (Góc ngoài) + Snare dây lò xo (Mép trên)
 * - Vùng chuyển tiếp trên (y=31%): Slap góc ngoài + Open Tone gỗ ấm ở giữa-trên
 * - Đúng 1/3 trên đến giữa mặt trống (y=48%, ~12-20cm dưới mép trên): Kick / Bass lòng bàn tay
 * - Nửa dưới gần logo CORO & lỗ hơi cửa trước: KHÔNG đánh tay, chỉ dùng đặt gót chân (Heel Mute)
 */
export const ZONE_DEFAULT_COORDS: Record<CajonZoneId, { xPct: number; yPct: number }> = {
  "ghost-l": { xPct: 23, yPct: 19 },
  "snare-l": { xPct: 40, yPct: 19 },
  "snare-r": { xPct: 60, yPct: 19 },
  "ghost-r": { xPct: 77, yPct: 19 },
  "slap-l": { xPct: 26, yPct: 31 },
  tone: { xPct: 50, yPct: 31 },
  "slap-r": { xPct: 74, yPct: 31 },
  bass: { xPct: 50, yPct: 48 },
  "side-l": { xPct: 11, yPct: 36 },
  "side-r": { xPct: 89, yPct: 36 },
  "hihat-closed": { xPct: 18, yPct: 92 },
  "hihat-open": { xPct: 50, yPct: 92 },
  "hihat-pedal": { xPct: 82, yPct: 92 },
};

interface RecoilPose {
  rx: number;
  ry: number;
  tx: number;
  ty: number;
  scale: number;
}

const REST_POSE: RecoilPose = { rx: 0, ry: 0, tx: 0, ty: 0, scale: 1 };

function getStrikePose(zone: CajonZoneId, velocityPct: number): RecoilPose {
  const k = Math.max(0.55, Math.min(1.15, velocityPct / 88));
  switch (zone) {
    case "slap-l":
      return { rx: -2.0 * k, ry: -2.4 * k, tx: -1 * k, ty: 1 * k, scale: 1 - 0.008 * k };
    case "slap-r":
      return { rx: -2.0 * k, ry: 2.4 * k, tx: 1 * k, ty: 1 * k, scale: 1 - 0.008 * k };
    case "snare-l":
      return { rx: -2.1 * k, ry: -1.4 * k, tx: -0.5 * k, ty: 1 * k, scale: 1 - 0.007 * k };
    case "snare-r":
      return { rx: -2.1 * k, ry: 1.4 * k, tx: 0.5 * k, ty: 1 * k, scale: 1 - 0.007 * k };
    case "ghost-l":
      return { rx: -1.0 * k, ry: -1.2 * k, tx: 0, ty: 0.5 * k, scale: 1 - 0.003 * k };
    case "ghost-r":
      return { rx: -1.0 * k, ry: 1.2 * k, tx: 0, ty: 0.5 * k, scale: 1 - 0.003 * k };
    case "tone":
      return { rx: -1.1 * k, ry: 0, tx: 0, ty: 1.2 * k, scale: 1 - 0.006 * k };
    case "bass":
      return { rx: 0.8 * k, ry: 0, tx: 0, ty: 2.2 * k, scale: 1 - 0.014 * k };
    case "side-l":
      return { rx: 0, ry: -2.2 * k, tx: 2.4 * k, ty: 0, scale: 1 - 0.004 * k };
    case "side-r":
      return { rx: 0, ry: 2.2 * k, tx: -2.4 * k, ty: 0, scale: 1 - 0.004 * k };
    default:
      return REST_POSE;
  }
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function readCssVar(styles: CSSStyleDeclaration, name: string, fallback: string): string {
  return styles.getPropertyValue(name).trim() || fallback;
}

export function CoroCajonDrum({
  bodySeries,
  woodSeries,
  snareTensionPct,
  heelMuted,
  showZoneMap,
  showKeyHints,
  showSnareXray,
  activeZones,
  guidedZones,
  impacts,
  onStrikeZone,
  onMisplacedLowerTap,
  onToggleHeel,
}: CoroCajonDrumProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [pose, setPose] = useState<RecoilPose>(REST_POSE);
  const poseTimerRef = useRef<number | null>(null);
  const lastImpactIdRef = useRef<number>(0);

  const activePhoto = CORO_PHOTO_MAP[bodySeries][woodSeries];
  const isFrontPort = bodySeries === "s-series";

  useEffect(() => {
    Object.values(CORO_PHOTO_MAP).forEach((group) => {
      Object.values(group).forEach((item) => {
        const pre = new Image();
        pre.src = item.src;
      });
    });
  }, []);

  useEffect(() => {
    const latest = impacts[impacts.length - 1];
    if (!latest || latest.id === lastImpactIdRef.current) return;
    lastImpactIdRef.current = latest.id;

    if (
      latest.zone === "hihat-closed" ||
      latest.zone === "hihat-open" ||
      latest.zone === "hihat-pedal"
    ) {
      return;
    }

    setPose(getStrikePose(latest.zone, latest.velocityPct));
    if (poseTimerRef.current !== null) window.clearTimeout(poseTimerRef.current);
    poseTimerRef.current = window.setTimeout(() => {
      setPose(REST_POSE);
      poseTimerRef.current = null;
    }, 95);
  }, [impacts]);

  useEffect(() => {
    return () => {
      if (poseTimerRef.current !== null) window.clearTimeout(poseTimerRef.current);
    };
  }, []);

  const guidedList = useMemo(() => Array.from(guidedZones), [guidedZones]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const styles = getComputedStyle(document.documentElement);
    const primary = readCssVar(styles, "--primary", "rgb(37, 99, 235)");
    const foreground = readCssVar(styles, "--foreground", "rgb(44, 44, 44)");
    const surface = readCssVar(styles, "--surface", "rgb(255, 255, 255)");
    const snareWire = readCssVar(styles, "--coro-snare-wire", "rgb(215, 222, 232)");

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = 350;
    const H = 490;
    if (canvas.width !== W * dpr || canvas.height !== H * dpr) {
      canvas.width = W * dpr;
      canvas.height = H * dpr;
    }

    let rafId = 0;
    const isSnareVibrating = Boolean(
      activeZones["snare-l"] ||
        activeZones["snare-r"] ||
        activeZones["slap-l"] ||
        activeZones["slap-r"] ||
        activeZones["ghost-l"] ||
        activeZones["ghost-r"] ||
        activeZones.bass
    );

    const drawFrame = () => {
      const now = Date.now();
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, W, H);

      // 1. Dây lò xo Snare chữ V sát mép trên cùng bên trong mặt gỗ (đúng vị trí thực tế Coro Cajon)
      if (showSnareXray && snareTensionPct > 0) {
        const vib = isSnareVibrating ? Math.sin(now * 0.14) * 1.4 : 0;
        ctx.save();
        ctx.strokeStyle = snareWire;
        ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
        ctx.shadowBlur = 4;
        ctx.globalAlpha = Math.max(0.28, (snareTensionPct / 100) * 0.82);
        ctx.setLineDash([2.5, 3]);
        ctx.lineWidth = 3.2;

        ctx.beginPath();
        ctx.moveTo(74 + vib, 68);
        ctx.lineTo(148 + vib, 162);
        ctx.moveTo(88 + vib, 66);
        ctx.lineTo(160 + vib, 158);
        ctx.moveTo(276 - vib, 68);
        ctx.lineTo(202 - vib, 162);
        ctx.moveTo(262 - vib, 66);
        ctx.lineTo(190 - vib, 158);
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.lineWidth = 1.5;
        ctx.globalAlpha = Math.max(0.18, (snareTensionPct / 100) * 0.45);
        ctx.beginPath();
        ctx.moveTo(64, 164);
        ctx.lineTo(286, 164);
        ctx.stroke();
        ctx.restore();
      }

      // 2. Vòng sáng dẫn nhịp nhẹ nhàng trên mặt gỗ khi đang bật phát điệu + Sáng nhịp
      if (guidedList.length > 0) {
        ctx.save();
        for (const z of guidedList) {
          if (z === "hihat-closed" || z === "hihat-open" || z === "hihat-pedal") continue;
          const def = ZONE_DEFAULT_COORDS[z];
          const gx = (def.xPct / 100) * W;
          const gy = (def.yPct / 100) * H;
          const radius = z === "bass" ? 32 : 20;

          const grad = ctx.createRadialGradient(gx, gy, 2, gx, gy, radius);
          grad.addColorStop(0, "rgba(255, 255, 255, 0.36)");
          grad.addColorStop(0.65, "rgba(37, 99, 235, 0.26)");
          grad.addColorStop(1, "rgba(37, 99, 235, 0)");
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(gx, gy, radius, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = surface;
          ctx.globalAlpha = 0.88;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(gx, gy, radius * 0.72, 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        ctx.restore();
      }

      // 3. Ký hiệu gót chân bịt Bass (nằm đúng nửa dưới trống — phía dưới vùng đánh tay và phía trên logo CORO)
      if (heelMuted) {
        ctx.save();
        const heelY = isFrontPort ? 298 : 344;
        drawRoundedRect(ctx, 134, heelY, 82, 30, 15);
        ctx.fillStyle = "rgba(18, 18, 22, 0.75)";
        ctx.fill();
        ctx.strokeStyle = primary;
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.fillStyle = surface;
        ctx.font = "700 10px Inter, ui-sans-serif, system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("BỊT GÓT", 175, heelY + 19);
        ctx.restore();
      }

      // 4. Sóng xung kích âm học 60fps + luồng hơi cộng hưởng thoát qua lỗ cửa trước S-Series khi đánh Kick/Bass
      let hasAnimatingImpacts = false;
      for (const imp of impacts) {
        if (
          imp.zone === "hihat-closed" ||
          imp.zone === "hihat-open" ||
          imp.zone === "hihat-pedal"
        ) {
          continue;
        }
        const age = Math.max(0, now - imp.createdAt);
        const progress = Math.min(1, age / 280);
        if (progress < 1) hasAnimatingImpacts = true;

        const easeOut = 1 - Math.pow(1 - progress, 3);
        const fade = Math.max(0, 1 - progress);
        const cx = (imp.xPct / 100) * W;
        const cy = (imp.yPct / 100) * H;
        const maxRadius = (imp.zone === "bass" ? 34 : 22) + (imp.velocityPct / 100) * 18;
        const r = 8 + easeOut * maxRadius;

        ctx.save();
        const flashGrad = ctx.createRadialGradient(cx, cy, 1, cx, cy, r * 0.9);
        flashGrad.addColorStop(0, `rgba(255, 255, 255, ${(0.52 * fade).toFixed(3)})`);
        flashGrad.addColorStop(0.55, `rgba(255, 240, 214, ${(0.22 * fade).toFixed(3)})`);
        flashGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
        ctx.fillStyle = flashGrad;
        ctx.beginPath();
        ctx.arc(cx, cy, r * 0.9, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = surface;
        ctx.globalAlpha = 0.85 * fade;
        ctx.lineWidth = 2.2 - easeOut * 1.1;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = primary;
        ctx.globalAlpha = 0.72 * fade;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(cx, cy, r * 0.58, 0, Math.PI * 2);
        ctx.stroke();

        // Luồng cộng hưởng hơi bật ra ngay tại miệng lỗ cửa trước S-Series khi đánh Kick/Bass
        if (isFrontPort && imp.zone === "bass" && !heelMuted) {
          const portY = 412;
          const expand = easeOut * 16;
          ctx.globalAlpha = 0.42 * fade;
          ctx.strokeStyle = surface;
          ctx.lineWidth = 1.8;
          drawRoundedRect(
            ctx,
            68 - expand * 0.6,
            portY - 22 - expand * 0.35,
            214 + expand * 1.2,
            44 + expand * 0.7,
            14
          );
          ctx.stroke();
        }

        const pillX = Math.max(48, Math.min(W - 48, cx));
        const pillY = Math.max(66, cy - 20 - easeOut * 10);
        ctx.globalAlpha = Math.min(1, fade * 1.35);
        drawRoundedRect(ctx, pillX - 36, pillY - 11, 72, 22, 11);
        ctx.fillStyle = foreground;
        ctx.fill();
        ctx.fillStyle = surface;
        ctx.font = "600 11px Inter, ui-sans-serif, system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(imp.label, pillX, pillY + 4);
        ctx.restore();
      }

      ctx.restore();

      if (hasAnimatingImpacts || (showSnareXray && isSnareVibrating)) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    drawFrame();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [snareTensionPct, heelMuted, showSnareXray, activeZones, guidedList, impacts, isFrontPort]);

  const handleZonePointer = (
    zone: CajonZoneId,
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    const stageEl = e.currentTarget.closest<HTMLElement>("[data-cajon-stage]");
    const btnRect = e.currentTarget.getBoundingClientRect();

    const cx = btnRect.left + btnRect.width / 2;
    const cy = btnRect.top + btnRect.height / 2;
    const nx = btnRect.width > 0 ? Math.min(1, Math.abs(e.clientX - cx) / (btnRect.width / 2)) : 0;
    const ny = btnRect.height > 0 ? Math.min(1, Math.abs(e.clientY - cy) / (btnRect.height / 2)) : 0;
    const dist = Math.min(1, Math.hypot(nx, ny));
    const velocityScale = Math.max(0.72, Math.min(1.08, 1.06 - dist * 0.28));

    let xPct = ZONE_DEFAULT_COORDS[zone].xPct;
    let yPct = ZONE_DEFAULT_COORDS[zone].yPct;
    if (stageEl) {
      const sRect = stageEl.getBoundingClientRect();
      if (sRect.width > 0 && sRect.height > 0) {
        xPct = Math.max(8, Math.min(92, ((e.clientX - sRect.left) / sRect.width) * 100));
        yPct = Math.max(12, Math.min(64, ((e.clientY - sRect.top) / sRect.height) * 100));
      }
    }

    onStrikeZone(zone, { xPct, yPct, velocityScale });
  };

  const handleKeyPressZone = (
    zone: CajonZoneId,
    e: React.KeyboardEvent<HTMLButtonElement>
  ) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const def = ZONE_DEFAULT_COORDS[zone];
      onStrikeZone(zone, { xPct: def.xPct, yPct: def.yPct, velocityScale: 1 });
    }
  };

  const zoneOverlayClass = (zone: CajonZoneId) => {
    const isHit = Boolean(activeZones[zone]);
    const isGuided = guidedZones.has(zone);
    return cn(
      "relative flex cursor-pointer flex-col items-center justify-center rounded-xl text-center outline-hidden transition-colors duration-75 touch-none select-none",
      isHit
        ? "bg-primary/20 ring-2 ring-inset ring-white/85"
        : isGuided
          ? "bg-primary/14 ring-2 ring-inset ring-white/75"
          : showZoneMap
            ? "bg-black/14 ring-1 ring-inset ring-white/45 hover:bg-primary/20"
            : "hover:bg-primary/12"
    );
  };

  const zoneBadgeClass = (zone: CajonZoneId) => {
    const isHit = Boolean(activeZones[zone]);
    const isGuided = guidedZones.has(zone);
    if (isHit || isGuided) {
      return "bg-primary text-primary-foreground shadow-sm";
    }
    return "bg-black/74 text-white shadow-sm";
  };

  const stageTransform = `perspective(1000px) translate3d(${pose.tx.toFixed(2)}px, ${pose.ty.toFixed(2)}px, 0) rotateX(${pose.rx.toFixed(2)}deg) rotateY(${pose.ry.toFixed(2)}deg) scale(${pose.scale.toFixed(4)})`;

  return (
    <div className="flex flex-col items-center">
      {/* Khung sân khấu trống Coro Cajon studio thực tế tỷ lệ 5:7 (700 x 980) */}
      <div
        data-cajon-stage
        className="relative mx-auto w-full max-w-[390px] select-none touch-none transition-transform duration-100 ease-out will-change-transform motion-reduce:transition-none"
        style={{ aspectRatio: "700 / 980", transform: stageTransform }}
      >
        {/* Lớp 1: Ảnh studio trống Coro Cajon thật hòa nền trắng liền mạch */}
        <img
          src={activePhoto.src}
          alt={activePhoto.alt}
          draggable={false}
          decoding="async"
          className="pointer-events-none block h-full w-full select-none object-contain mix-blend-multiply"
        />

        {/* Lớp 2: Canvas VFX trong suốt cho sóng âm, luồng hơi lỗ trước S-Series & dây snare X-quang */}
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 block h-full w-full"
        />

        {/* Lớp 3: Hai cạnh thùng gỗ bạch dương trái/phải đúng tầm tay trên–giữa */}
        <button
          type="button"
          data-cajon-zone="side-l"
          aria-label="Hông gỗ Trái phím A"
          onPointerDown={(e) => handleZonePointer("side-l", e)}
          onKeyDown={(e) => handleKeyPressZone("side-l", e)}
          className={cn(
            "absolute top-[13%] left-[3.5%] flex h-[48%] w-[12%] cursor-pointer items-center justify-center rounded-l-xl outline-hidden transition-colors touch-none",
            activeZones["side-l"]
              ? "bg-primary/35 ring-2 ring-inset ring-primary"
              : showZoneMap
                ? "bg-black/10 ring-1 ring-inset ring-black/15 hover:bg-primary/18"
                : "hover:bg-primary/18"
          )}
        >
          {showZoneMap ? (
            <span className="whitespace-nowrap rounded bg-black/74 px-1 py-1.5 text-xs font-medium text-white [writing-mode:vertical-rl]">
              Hông{showKeyHints ? " · A" : ""}
            </span>
          ) : null}
        </button>

        <button
          type="button"
          data-cajon-zone="side-r"
          aria-label="Hông gỗ Phải phím ;"
          onPointerDown={(e) => handleZonePointer("side-r", e)}
          onKeyDown={(e) => handleKeyPressZone("side-r", e)}
          className={cn(
            "absolute top-[13%] right-[3.5%] flex h-[48%] w-[12%] cursor-pointer items-center justify-center rounded-r-xl outline-hidden transition-colors touch-none",
            activeZones["side-r"]
              ? "bg-primary/35 ring-2 ring-inset ring-primary"
              : showZoneMap
                ? "bg-black/10 ring-1 ring-inset ring-black/15 hover:bg-primary/18"
                : "hover:bg-primary/18"
          )}
        >
          {showZoneMap ? (
            <span className="whitespace-nowrap rounded bg-black/74 px-1 py-1.5 text-xs font-medium text-white [writing-mode:vertical-rl]">
              Hông{showKeyHints ? " · ;" : ""}
            </span>
          ) : null}
        </button>

        {/* Lớp 4: Vùng đánh tay CHUẨN KỸ THUẬT CORO CAJON (tập trung trọn vẹn ở nửa trên mặt gỗ: 0–24cm tính từ mép trên) */}
        <div className="absolute top-[13.2%] left-[15.8%] flex h-[47.5%] w-[68.4%] flex-col gap-1 p-1.5">
          {/* Hàng 1 (Sát mép viền trên cùng 0–9cm): 2 góc ngoài Hi-Hat đầu ngón tay (g) + 2 vùng Snare dây lò xo (S) */}
          <div className="grid h-[28%] grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)_minmax(0,1.1fr)_minmax(0,0.9fr)] gap-1">
            <button
              type="button"
              data-cajon-zone="ghost-l"
              aria-label="Hi-Hat / Ghost góc trên Trái (g) phím S"
              onPointerDown={(e) => handleZonePointer("ghost-l", e)}
              onKeyDown={(e) => handleKeyPressZone("ghost-l", e)}
              className={zoneOverlayClass("ghost-l")}
            >
              {showZoneMap || activeZones["ghost-l"] || guidedZones.has("ghost-l") ? (
                <span className={cn("rounded-md px-1 py-0.5 text-xs font-semibold leading-none", zoneBadgeClass("ghost-l"))}>
                  HH{showKeyHints ? "·S" : ""}
                </span>
              ) : null}
            </button>

            <button
              type="button"
              data-cajon-zone="snare-l"
              aria-label="Snare mép trên Trái (S) phím D"
              onPointerDown={(e) => handleZonePointer("snare-l", e)}
              onKeyDown={(e) => handleKeyPressZone("snare-l", e)}
              className={zoneOverlayClass("snare-l")}
            >
              {showZoneMap || activeZones["snare-l"] || guidedZones.has("snare-l") ? (
                <span className={cn("rounded-md px-1.5 py-0.5 text-xs font-semibold leading-none", zoneBadgeClass("snare-l"))}>
                  S{showKeyHints ? " · D" : ""}
                </span>
              ) : null}
            </button>

            <button
              type="button"
              data-cajon-zone="snare-r"
              aria-label="Snare mép trên Phải (S) phím K"
              onPointerDown={(e) => handleZonePointer("snare-r", e)}
              onKeyDown={(e) => handleKeyPressZone("snare-r", e)}
              className={zoneOverlayClass("snare-r")}
            >
              {showZoneMap || activeZones["snare-r"] || guidedZones.has("snare-r") ? (
                <span className={cn("rounded-md px-1.5 py-0.5 text-xs font-semibold leading-none", zoneBadgeClass("snare-r"))}>
                  S{showKeyHints ? " · K" : ""}
                </span>
              ) : null}
            </button>

            <button
              type="button"
              data-cajon-zone="ghost-r"
              aria-label="Hi-Hat / Ghost góc trên Phải (g) phím L"
              onPointerDown={(e) => handleZonePointer("ghost-r", e)}
              onKeyDown={(e) => handleKeyPressZone("ghost-r", e)}
              className={zoneOverlayClass("ghost-r")}
            >
              {showZoneMap || activeZones["ghost-r"] || guidedZones.has("ghost-r") ? (
                <span className={cn("rounded-md px-1 py-0.5 text-xs font-semibold leading-none", zoneBadgeClass("ghost-r"))}>
                  HH{showKeyHints ? "·L" : ""}
                </span>
              ) : null}
            </button>
          </div>

          {/* Hàng 2 (9–14cm dưới mép trên): Mép Slap nhấn Trái/Phải + Open Tone gỗ ấm ở giữa-trên */}
          <div className="grid h-[25%] grid-cols-3 gap-1">
            <button
              type="button"
              data-cajon-zone="slap-l"
              aria-label="Slap góc Trái phím Q"
              onPointerDown={(e) => handleZonePointer("slap-l", e)}
              onKeyDown={(e) => handleKeyPressZone("slap-l", e)}
              className={zoneOverlayClass("slap-l")}
            >
              {showZoneMap || activeZones["slap-l"] || guidedZones.has("slap-l") ? (
                <span className={cn("rounded-md px-1.5 py-0.5 text-xs font-semibold leading-none", zoneBadgeClass("slap-l"))}>
                  Slap{showKeyHints ? "·Q" : ""}
                </span>
              ) : null}
            </button>

            <button
              type="button"
              data-cajon-zone="tone"
              aria-label="Open Tone phím G hoặc H"
              onPointerDown={(e) => handleZonePointer("tone", e)}
              onKeyDown={(e) => handleKeyPressZone("tone", e)}
              className={zoneOverlayClass("tone")}
            >
              {showZoneMap || activeZones.tone || guidedZones.has("tone") ? (
                <span className={cn("rounded-md px-1.5 py-0.5 text-xs font-semibold leading-none", zoneBadgeClass("tone"))}>
                  Tone{showKeyHints ? "·G" : ""}
                </span>
              ) : null}
            </button>

            <button
              type="button"
              data-cajon-zone="slap-r"
              aria-label="Slap góc Phải phím P"
              onPointerDown={(e) => handleZonePointer("slap-r", e)}
              onKeyDown={(e) => handleKeyPressZone("slap-r", e)}
              className={zoneOverlayClass("slap-r")}
            >
              {showZoneMap || activeZones["slap-r"] || guidedZones.has("slap-r") ? (
                <span className={cn("rounded-md px-1.5 py-0.5 text-xs font-semibold leading-none", zoneBadgeClass("slap-r"))}>
                  Slap{showKeyHints ? "·P" : ""}
                </span>
              ) : null}
            </button>
          </div>

          {/* Hàng 3 (ĐÚNG 1/3 trên đến chính giữa mặt trống, 12–23cm dưới mép trên): KICK / BASS lòng bàn tay */}
          <button
            type="button"
            data-cajon-zone="bass"
            aria-label={heelMuted ? "Bass Bịt Gót (Heel) phím F hoặc J" : "Kick / Bass Trầm (B) phím F hoặc J"}
            onPointerDown={(e) => handleZonePointer("bass", e)}
            onKeyDown={(e) => handleKeyPressZone("bass", e)}
            className={cn(zoneOverlayClass("bass"), "h-[47%] w-full")}
          >
            {showZoneMap || activeZones.bass || guidedZones.has("bass") ? (
              <span className={cn("rounded-lg px-2.5 py-1 text-xs font-semibold", zoneBadgeClass("bass"))}>
                {heelMuted ? "Bass Bịt Gót" : "Kick / Bass (B)"}
                {showKeyHints ? " · F / J" : ""}
              </span>
            ) : null}
          </button>
        </div>

        {/* Lớp 5: Vùng nhắc sư phạm khi người mới vô tình chạm thấp xuống nửa dưới gần logo CORO / lỗ thoát âm */}
        {onMisplacedLowerTap ? (
          <div
            data-cajon-lower-guard
            onPointerDown={(e) => {
              if (e.pointerType === "mouse" && e.button !== 0) return;
              onMisplacedLowerTap();
            }}
            className="absolute top-[62%] left-[16%] h-[28%] w-[68%] cursor-default touch-none"
            aria-hidden="true"
          />
        ) : null}
      </div>

      {/* Bộ Hi-Hat Cymbal đi kèm (Đóng / Mở / Đạp Pedal có Choke ngắt tiếng thật) */}
      <div className="mt-2.5 grid w-full max-w-[390px] grid-cols-3 gap-2">
        {(
          [
            { zone: "hihat-closed", title: "Hi-Hat Đóng", keyHint: "E / I" },
            { zone: "hihat-open", title: "Hi-Hat Mở", keyHint: "R / O" },
            { zone: "hihat-pedal", title: "Pedal Chick", keyHint: "C" },
          ] as const
        ).map((item) => {
          const isHit = Boolean(activeZones[item.zone]);
          return (
            <button
              key={item.zone}
              type="button"
              data-cajon-zone={item.zone}
              aria-label={`${item.title} phím ${item.keyHint}`}
              onPointerDown={(e) => {
                if (e.pointerType === "mouse" && e.button !== 0) return;
                e.preventDefault();
                const def = ZONE_DEFAULT_COORDS[item.zone];
                onStrikeZone(item.zone, { xPct: def.xPct, yPct: def.yPct, velocityScale: 1 });
              }}
              onKeyDown={(e) => handleKeyPressZone(item.zone, e)}
              className={cn(
                "flex min-h-11 cursor-pointer flex-col items-center justify-center rounded-xl border px-2 py-1.5 text-center outline-hidden transition-colors touch-none select-none",
                isHit
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border-strong bg-surface text-foreground hover:bg-button-hover"
              )}
            >
              <span className="text-xs font-semibold leading-tight">{item.title}</span>
              {showKeyHints ? (
                <span
                  className={cn(
                    "mt-0.5 hidden font-mono text-xs leading-none lg:inline",
                    isHit ? "text-primary-foreground/85" : "text-muted"
                  )}
                >
                  {item.keyHint}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Bàn đạp Gót chân bịt Bass ngay dưới chân trống */}
      <div className="mt-2 flex w-full max-w-[390px] items-center justify-center">
        <button
          type="button"
          aria-pressed={heelMuted}
          onClick={onToggleHeel}
          className={cn(
            "inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border px-4 text-xs font-medium outline-hidden transition-colors",
            heelMuted
              ? "border-primary bg-primary text-primary-foreground hover:bg-primary-hover"
              : "border-border-strong bg-surface text-foreground hover:bg-button-hover"
          )}
        >
          <span>
            {heelMuted
              ? "Đang bịt gót Bass (Nhả để về Bass sâu)"
              : "Đặt gót chân bịt Bass (Heel Mute)"}
          </span>
          {showKeyHints ? (
            <kbd
              className={cn(
                "hidden rounded px-1.5 py-0.5 font-mono text-xs lg:inline-block",
                heelMuted
                  ? "bg-white/20 text-primary-foreground"
                  : "border border-border-strong bg-surface text-muted"
              )}
            >
              Giữ V
            </kbd>
          ) : null}
        </button>
      </div>
    </div>
  );
}
