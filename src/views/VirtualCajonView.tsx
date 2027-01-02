import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Minus, Play, Plus, RotateCcw, Square, Timer, Volume2 } from "lucide-react";
import {
  cajonAudio,
  type CajonBodySeries,
  type CajonRoomPreset,
  type CajonZoneId,
  type SampleBankStatus,
} from "../audio/cajonAudio";
import { GROOVE_PRESETS } from "../data/grooves";
import type {
  GroovePreset,
  GrooveTierKey,
  NotationMode,
  StudioContextSong,
  TimeSignature,
} from "../types/cajon";
import { getGuitarProgression } from "../utils/chords";
import {
  getNextAbsoluteStepAtMediaTime,
  getSongGridPositionForStep,
  mediaSecToAudioCtxTime,
  readSmoothedMediaSec,
} from "../utils/songSync";
import { formatStepCellToken } from "../utils/text";
import {
  evaluateHitTiming,
  getSuggestedZonesForCell,
  markTargetVoiceMatched,
  summarizeTimingTendency,
  type ExpectedHitTarget,
  type HitEvaluation,
} from "../utils/timing";
import {
  CoroCajonDrum,
  ZONE_DEFAULT_COORDS,
  type CoroWoodSeries,
  type DrumImpact,
} from "../components/CoroCajonDrum";
import {
  SongBackingPlayer,
  type LocalBackingTrack,
  type SongSyncBridge,
} from "../components/SongBackingPlayer";
import { Button, cn } from "../components/ui/Button";
import { RangeSlider } from "../components/ui/RangeSlider";
import { SegmentedControl } from "../components/ui/SegmentedControl";
import { SelectField } from "../components/ui/SelectField";
import { StatusBadge, SwitchControl } from "../components/ui/StatusBadge";

type DynamicLevel = "soft" | "normal" | "accent";

interface VirtualCajonViewProps {
  selectedGrooveId: string;
  onSelectGroove: (grooveId: string) => void;
  bpm: number;
  onChangeBpm: (nextBpm: number) => void;
  activeTier: GrooveTierKey;
  onChangeTier: (tier: GrooveTierKey) => void;
  notationMode: NotationMode;
  activeSong: StudioContextSong | null;
  onDismissSong: () => void;
  localBackingTrack: LocalBackingTrack | null;
  onSelectLocalBackingTrack: (songId: string, file: File) => void;
  onClearLocalBackingTrack: () => void;
  onUpdateSongUrl: (songId: string, nextUrl: string) => void;
  onUpdateSongBeatOffset: (songId: string, nextOffsetSec: number | undefined) => void;
  onUpdateSongBpm: (songId: string, nextBpm: number) => void;
  songMixWithGroove: boolean;
  onChangeSongMixWithGroove: (next: boolean) => void;
  songMixClickEnabled: boolean;
  onChangeSongMixClickEnabled: (next: boolean) => void;
  onOpenStudio?: () => void;
  onNotify?: (message: string, detail?: string, tone?: "success" | "info") => void;
  activeSeconds: number;
  onTickSecond: () => void;
  onResetSeconds: () => void;
  onLogPracticeMinutes: (minutes: number, grooveName: string, bpm: number) => void;
}

interface ScheduledUiTick {
  time: number;
  step: number;
  bar: number;
  isCountIn: boolean;
  countInBeat: number;
}

const ZONE_LABELS: Record<CajonZoneId, { short: string; hitTag: string }> = {
  "slap-l": { short: "Slap Trái", hitTag: "Slap L" },
  "slap-r": { short: "Slap Phải", hitTag: "Slap R" },
  "snare-l": { short: "Snare Trái", hitTag: "Chát L" },
  "snare-r": { short: "Snare Phải", hitTag: "Chát R" },
  "ghost-l": { short: "Hi-Hat góc Trái", hitTag: "tíc L" },
  "ghost-r": { short: "Hi-Hat góc Phải", hitTag: "tíc R" },
  tone: { short: "Open Tone", hitTag: "Tone" },
  bass: { short: "Kick / Bass (1/3 trên–giữa)", hitTag: "Bùm" },
  "side-l": { short: "Hông Trái", hitTag: "Hông L" },
  "side-r": { short: "Hông Phải", hitTag: "Hông R" },
  "hihat-closed": { short: "Hi-Hat Đóng", hitTag: "HH Đóng" },
  "hihat-open": { short: "Hi-Hat Mở", hitTag: "HH Mở" },
  "hihat-pedal": { short: "Pedal Hi-Hat", hitTag: "Chick" },
};

const KEY_TO_STRIKE: Record<string, { zone: CajonZoneId; xPct: number; yPct: number }> = {
  s: { zone: "ghost-l", xPct: 23, yPct: 19 },
  d: { zone: "snare-l", xPct: 40, yPct: 19 },
  k: { zone: "snare-r", xPct: 60, yPct: 19 },
  l: { zone: "ghost-r", xPct: 77, yPct: 19 },
  q: { zone: "slap-l", xPct: 26, yPct: 31 },
  g: { zone: "tone", xPct: 46, yPct: 31 },
  h: { zone: "tone", xPct: 54, yPct: 31 },
  p: { zone: "slap-r", xPct: 74, yPct: 31 },
  f: { zone: "bass", xPct: 43, yPct: 48 },
  j: { zone: "bass", xPct: 57, yPct: 48 },
  a: { zone: "side-l", xPct: 11, yPct: 36 },
  ";": { zone: "side-r", xPct: 89, yPct: 36 },
  e: { zone: "hihat-closed", xPct: 18, yPct: 92 },
  i: { zone: "hihat-closed", xPct: 18, yPct: 92 },
  r: { zone: "hihat-open", xPct: 50, yPct: 92 },
  o: { zone: "hihat-open", xPct: 50, yPct: 92 },
  c: { zone: "hihat-pedal", xPct: 82, yPct: 92 },
};

const DYNAMIC_VELOCITY: Record<DynamicLevel, number> = {
  soft: 0.62,
  normal: 0.92,
  accent: 1.12,
};

function getCountInCount(ts: TimeSignature): number {
  if (ts === "3/4") return 3;
  if (ts === "6/8") return 6;
  return 4;
}

function getSnareTensionText(pct: number): string {
  if (pct <= 10) return "Tắt dây (Gỗ Peru)";
  if (pct <= 45) return "Dây lỏng ấm";
  if (pct <= 80) return "Chuẩn Coro";
  return "Dây căng sắc";
}

export function VirtualCajonView({
  selectedGrooveId,
  onSelectGroove,
  bpm,
  onChangeBpm,
  activeTier,
  onChangeTier,
  notationMode,
  activeSong,
  onDismissSong,
  localBackingTrack,
  onSelectLocalBackingTrack,
  onClearLocalBackingTrack,
  onUpdateSongUrl,
  onUpdateSongBeatOffset,
  onUpdateSongBpm,
  songMixWithGroove,
  onChangeSongMixWithGroove,
  songMixClickEnabled,
  onChangeSongMixClickEnabled,
  onOpenStudio,
  onNotify,
  activeSeconds,
  onTickSecond,
  onResetSeconds,
  onLogPracticeMinutes,
}: VirtualCajonViewProps) {
  const preset: GroovePreset = useMemo(
    () => GROOVE_PRESETS.find((g) => g.id === selectedGrooveId) ?? GROOVE_PRESETS[0],
    [selectedGrooveId]
  );

  // Tùy chỉnh cây trống Coro & âm sắc studio thật (mặc định S-Series cửa trước)
  const [bodySeries, setBodySeries] = useState<CajonBodySeries>(() => cajonAudio.getBodySeries());
  const [woodSeries, setWoodSeries] = useState<CoroWoodSeries>("walnut");
  const [sampleStatus, setSampleStatus] = useState<SampleBankStatus>(() =>
    cajonAudio.getSampleStatus()
  );
  const [snareTensionPct, setSnareTensionPct] = useState(() =>
    Math.round(cajonAudio.getSnareTension() * 100)
  );
  const [roomPreset, setRoomPreset] = useState<CajonRoomPreset>(() => cajonAudio.getRoomPreset());
  const [dynamicLevel, setDynamicLevel] = useState<DynamicLevel>("normal");
  const [padVolume, setPadVolume] = useState(92);
  const [heelMuted, setHeelMuted] = useState(false);

  // Lớp hiển thị trên mặt trống gỗ (mặc định mặt trống Coro thật sạch gọn, bật Vùng gõ / Dây Snare khi cần soi kỹ)
  const [showZoneMap, setShowZoneMap] = useState(false);
  const [showSnareXray, setShowSnareXray] = useState(false);
  const [showZoneGuide, setShowZoneGuide] = useState(true);

  // Tùy chọn đệm nhịp (tắt mặc định Hi-Hat Cymbal để nghe chuẩn thuần Cajon trước, bật khi muốn tập kiểu full band)
  const [clickEnabled, setClickEnabled] = useState(true);
  const [hiHatGrooveEnabled, setHiHatGrooveEnabled] = useState(false);
  const [countInEnabled, setCountInEnabled] = useState(true);
  const [sampleGuideEnabled, setSampleGuideEnabled] = useState(false);
  const [guitarEnabled, setGuitarEnabled] = useState(false);

  // Trạng thái phát đệm độc lập & khóa pha theo nhạc bài hát
  const [isPlaying, setIsPlaying] = useState(false);
  const [songSyncBridge, setSongSyncBridge] = useState<SongSyncBridge>({
    mixEnabled: false,
    mixClickEnabled: false,
    isMediaPlaying: false,
    isBackingPlaying: false,
    playbackRate: 1,
    beatOffsetSec: 0,
    syncEpoch: 0,
    getSmoothedAnchor: () => null,
    toggleBackingPlay: () => {},
  });
  const songSyncBridgeRef = useRef(songSyncBridge);
  songSyncBridgeRef.current = songSyncBridge;
  const isSongMixActive = songSyncBridge.mixEnabled && songSyncBridge.isBackingPlaying;

  const [currentStep, setCurrentStep] = useState(-1);
  const [currentBar, setCurrentBar] = useState(1);
  const [countInBeat, setCountInBeat] = useState(0);
  const [activeZones, setActiveZones] = useState<Partial<Record<CajonZoneId, number>>>({});
  const [impacts, setImpacts] = useState<DrumImpact[]>([]);
  const [lastStrike, setLastStrike] = useState<{
    zone: CajonZoneId;
    velocityPct: number;
    heel: boolean;
  } | null>(null);
  const tapTimesRef = useRef<number[]>([]);
  const [tapFeedback, setTapFeedback] = useState(false);
  const [lowerZoneCoachTip, setLowerZoneCoachTip] = useState(false);
  const lowerCoachTimerRef = useRef<number | null>(null);

  const handleMisplacedLowerTap = useCallback(() => {
    setLowerZoneCoachTip(true);
    setActiveZones((prev) => ({ ...prev, bass: Date.now() }));
    const prevTimer = zoneTimersRef.current.bass;
    if (prevTimer !== undefined) window.clearTimeout(prevTimer);
    zoneTimersRef.current.bass = window.setTimeout(() => {
      setActiveZones((prev) => {
        const next = { ...prev };
        delete next.bass;
        return next;
      });
    }, 650);
    if (lowerCoachTimerRef.current !== null) window.clearTimeout(lowerCoachTimerRef.current);
    lowerCoachTimerRef.current = window.setTimeout(() => {
      setLowerZoneCoachTip(false);
      lowerCoachTimerRef.current = null;
    }, 3800);
  }, []);

  // Chấm độ chuẩn nhịp thời gian thực (±ms)
  const [lastEval, setLastEval] = useState<HitEvaluation | null>(null);
  const [totalJudged, setTotalJudged] = useState(0);
  const [accurateHits, setAccurateHits] = useState(0);
  const [streak, setStreak] = useState(0);
  const [recentOffsets, setRecentOffsets] = useState<number[]>([]);

  const expectedTargetsRef = useRef<ExpectedHitTarget[]>([]);
  const targetSeqRef = useRef(0);
  const impactSeqRef = useRef(0);
  const zoneTimersRef = useRef<Partial<Record<CajonZoneId, number>>>({});
  const impactTimersRef = useRef<Set<number>>(new Set());
  const heelHeldByKeyRef = useRef(false);

  const nextNoteTimeRef = useRef(0);
  const stepIndexRef = useRef(0);
  const barIndexRef = useRef(0);
  const countInRemainingRef = useRef(0);
  const timerIdRef = useRef<number | null>(null);
  const uiRafRef = useRef<number>(0);
  const uiQueueRef = useRef<ScheduledUiTick[]>([]);

  const onTickSecondRef = useRef(onTickSecond);
  onTickSecondRef.current = onTickSecond;

  const stateRef = useRef({
    bpm,
    preset,
    activeTier,
    clickEnabled,
    hiHatGrooveEnabled,
    sampleGuideEnabled,
    guitarEnabled,
    songKeyNote: activeSong?.keyNote,
    padVolume,
    heelMuted,
    dynamicLevel,
    isPlaying,
    isSongMixActive,
  });

  stateRef.current = {
    bpm,
    preset,
    activeTier,
    clickEnabled,
    hiHatGrooveEnabled,
    sampleGuideEnabled,
    guitarEnabled,
    songKeyNote: activeSong?.keyNote,
    padVolume,
    heelMuted,
    dynamicLevel,
    isPlaying,
    isSongMixActive,
  };

  useEffect(() => {
    cajonAudio.preloadSamples();
    return cajonAudio.subscribeSampleStatus(setSampleStatus);
  }, []);

  useEffect(() => {
    cajonAudio.setSnareTension(snareTensionPct / 100);
  }, [snareTensionPct]);

  useEffect(() => {
    cajonAudio.setRoomPreset(roomPreset);
  }, [roomPreset]);

  useEffect(() => {
    cajonAudio.setWoodModel(woodSeries);
  }, [woodSeries]);

  useEffect(() => {
    cajonAudio.setBodySeries(bodySeries);
  }, [bodySeries]);

  const resetTimingStats = useCallback(() => {
    setLastEval(null);
    setTotalJudged(0);
    setAccurateHits(0);
    setStreak(0);
    setRecentOffsets([]);
  }, []);

  useEffect(() => {
    stepIndexRef.current = 0;
    barIndexRef.current = 0;
    countInRemainingRef.current = 0;
    uiQueueRef.current = [];
    expectedTargetsRef.current = [];
    setCurrentStep(-1);
    setCurrentBar(1);
    setCountInBeat(0);
  }, [preset, activeTier]);

  const stopAccompaniment = useCallback(() => {
    if (timerIdRef.current !== null) {
      window.clearInterval(timerIdRef.current);
      timerIdRef.current = null;
    }
    if (uiRafRef.current) {
      cancelAnimationFrame(uiRafRef.current);
      uiRafRef.current = 0;
    }
    uiQueueRef.current = [];
    expectedTargetsRef.current = [];
    cajonAudio.stopSustainedVoices();
    setIsPlaying(false);
    setCurrentStep(-1);
    setCountInBeat(0);
  }, []);

  const startAccompaniment = useCallback(() => {
    const ctx = cajonAudio.ensureContext();
    stopAccompaniment();

    const s = stateRef.current;
    stepIndexRef.current = 0;
    barIndexRef.current = 0;
    countInRemainingRef.current = countInEnabled ? getCountInCount(s.preset.timeSignature) : 0;
    nextNoteTimeRef.current = ctx.currentTime + 0.05;
    uiQueueRef.current = [];
    expectedTargetsRef.current = [];
    setCurrentBar(1);
    setIsPlaying(true);

    const scheduleStep = () => {
      const st = stateRef.current;
      const steps = st.preset.tiers[st.activeTier].steps;
      const stepsPerBar = steps.length;
      const ts = st.preset.timeSignature;

      if (nextNoteTimeRef.current < ctx.currentTime - 0.15) {
        nextNoteTimeRef.current = ctx.currentTime + 0.04;
      }

      while (nextNoteTimeRef.current < ctx.currentTime + 0.12) {
        const time = nextNoteTimeRef.current;

        if (countInRemainingRef.current > 0) {
          const totalCount = getCountInCount(ts);
          const beatNum = totalCount - countInRemainingRef.current + 1;
          const isAccent = ts === "6/8" ? beatNum === 1 || beatNum === 4 : beatNum === 1;
          cajonAudio.triggerClick(time, isAccent, 0.72);
          uiQueueRef.current.push({
            time,
            step: -1,
            bar: 0,
            isCountIn: true,
            countInBeat: beatNum,
          });
          countInRemainingRef.current -= 1;
          nextNoteTimeRef.current += ts === "6/8" ? 60 / (st.bpm * 3) : 60 / st.bpm;
          continue;
        }

        const barIdx = barIndexRef.current;
        const stepIdx = stepIndexRef.current % stepsPerBar;
        const cell = steps[stepIdx];

        const isBeatStep = ts === "6/8" ? stepIdx % 2 === 0 : stepIdx % 4 === 0;
        if (st.clickEnabled && isBeatStep) {
          const isAccent = ts === "6/8" ? stepIdx === 0 || stepIdx === 6 : stepIdx === 0;
          cajonAudio.triggerClick(time, isAccent, 0.72);
        }

        if (st.sampleGuideEnabled && cell) {
          const guideVol = (st.padVolume / 100) * 0.58;
          if (cell.bass > 0) cajonAudio.triggerBass(time, cell.bass === 2 ? 0.95 : 0.74, guideVol);
          if (cell.snare > 0) {
            cajonAudio.triggerSnare(time, cell.snare === 2 ? 0.95 : 0.74, guideVol, {
              pan: cell.hand === "R" ? 0.18 : -0.18,
            });
          }
          if (cell.ghost > 0) {
            cajonAudio.triggerGhost(time, guideVol, {
              pan: cell.hand === "R" ? 0.15 : -0.15,
            });
          }
        }

        if (st.hiHatGrooveEnabled) {
          cajonAudio.triggerHiHatGrooveStep(
            time,
            stepIdx,
            ts,
            st.preset.chordFeel,
            (st.padVolume / 100) * 0.48
          );
        }

        if (st.guitarEnabled) {
          cajonAudio.triggerGuitarChord(
            time,
            barIdx,
            stepIdx,
            ts,
            st.preset.chordFeel,
            0.5,
            st.songKeyNote
          );
        }

        if (cell && (cell.bass > 0 || cell.snare > 0 || cell.ghost > 0)) {
          targetSeqRef.current += 1;
          expectedTargetsRef.current.push({
            id: `t-${targetSeqRef.current}`,
            time,
            step: stepIdx,
            needsBass: cell.bass > 0,
            needsSnare: cell.snare > 0,
            needsGhost: cell.ghost > 0,
            matched: false,
          });
          const cutoff = ctx.currentTime - 0.5;
          if (expectedTargetsRef.current.length > 48) {
            expectedTargetsRef.current = expectedTargetsRef.current.filter((t) => t.time >= cutoff);
          }
        }

        uiQueueRef.current.push({
          time,
          step: stepIdx,
          bar: barIdx + 1,
          isCountIn: false,
          countInBeat: 0,
        });

        nextNoteTimeRef.current += ts === "6/8" ? 60 / (st.bpm * 6) : 60 / (st.bpm * 4);
        if (stepIdx + 1 >= stepsPerBar) {
          stepIndexRef.current = 0;
          barIndexRef.current += 1;
        } else {
          stepIndexRef.current = stepIdx + 1;
        }
      }
    };

    const syncUi = () => {
      const now = ctx.currentTime;
      const q = uiQueueRef.current;
      let latest: ScheduledUiTick | null = null;
      while (q.length > 0 && q[0].time <= now + 0.015) {
        latest = q.shift() ?? null;
      }
      if (latest) {
        if (latest.isCountIn) {
          setCountInBeat(latest.countInBeat);
          setCurrentStep(-1);
        } else {
          setCountInBeat(0);
          setCurrentStep(latest.step);
          setCurrentBar(latest.bar);
        }
      }
      uiRafRef.current = requestAnimationFrame(syncUi);
    };

    timerIdRef.current = window.setInterval(scheduleStep, 25);
    uiRafRef.current = requestAnimationFrame(syncUi);
  }, [countInEnabled, stopAccompaniment]);

  useEffect(() => {
    return () => {
      stopAccompaniment();
      Object.values(zoneTimersRef.current).forEach((t) => {
        if (t !== undefined) window.clearTimeout(t);
      });
      impactTimersRef.current.forEach((t) => window.clearTimeout(t));
      impactTimersRef.current.clear();
      if (lowerCoachTimerRef.current !== null) window.clearTimeout(lowerCoachTimerRef.current);
    };
  }, [stopAccompaniment]);

  // Khi bật Ghép trống mẫu + Nhạc trên Trống ảo, tự bật tiếng trống mẫu tham khảo 1 lần (vẫn cho phép tắt tay bất cứ lúc nào)
  const prevMixRef = useRef(false);
  useEffect(() => {
    if (songMixWithGroove && !prevMixRef.current) {
      setSampleGuideEnabled(true);
    }
    prevMixRef.current = songMixWithGroove;
  }, [songMixWithGroove]);

  // Bộ lập lịch khóa pha theo nhạc bài (khi bật Ghép trống mẫu + Nhạc trên Trống Coro ảo)
  useEffect(() => {
    if (!isSongMixActive) return;

    const ctx = cajonAudio.ensureContext();
    let lastScheduledStep: number | null = null;
    let lastEpoch = -1;
    let lastPresetId = stateRef.current.preset.id;
    let lastBpm = stateRef.current.bpm;
    const syncQueue: Array<{ time: number; step: number; bar: number }> = [];

    const tickSchedule = () => {
      const bridge = songSyncBridgeRef.current;
      const st = stateRef.current;
      const anchor = bridge.getSmoothedAnchor();
      if (!anchor) return;

      const steps = st.preset.tiers[st.activeTier].steps;
      const stepsPerBar = steps.length;
      const ts = st.preset.timeSignature;
      const nowCtx = ctx.currentTime;
      const nowMedia = readSmoothedMediaSec(anchor, nowCtx);

      const needReset =
        lastScheduledStep === null ||
        bridge.syncEpoch !== lastEpoch ||
        st.preset.id !== lastPresetId ||
        st.bpm !== lastBpm;

      if (needReset) {
        lastEpoch = bridge.syncEpoch;
        lastPresetId = st.preset.id;
        lastBpm = st.bpm;
        syncQueue.length = 0;
        expectedTargetsRef.current = [];
        const firstStep = getNextAbsoluteStepAtMediaTime(
          nowMedia,
          bridge.beatOffsetSec,
          st.bpm,
          ts
        );
        lastScheduledStep = firstStep - 1;
      }

      let guard = 0;
      while (guard < 16) {
        guard += 1;
        const candidateStep = (lastScheduledStep ?? -1) + 1;
        const pos = getSongGridPositionForStep(
          candidateStep,
          bridge.beatOffsetSec,
          st.bpm,
          ts,
          stepsPerBar
        );
        const scheduledAudioTime = mediaSecToAudioCtxTime(pos.stepMediaSec, anchor);

        if (scheduledAudioTime > nowCtx + 0.12) break;
        if (scheduledAudioTime < nowCtx - 0.045) {
          lastScheduledStep = candidateStep;
          continue;
        }

        const triggerAt = Math.max(nowCtx, scheduledAudioTime);
        const cell = steps[pos.stepInBar];
        const isBeatStep = ts === "6/8" ? pos.stepInBar % 2 === 0 : pos.stepInBar % 4 === 0;

        if (bridge.mixClickEnabled && isBeatStep) {
          const isAccent = ts === "6/8" ? pos.stepInBar === 0 || pos.stepInBar === 6 : pos.stepInBar === 0;
          cajonAudio.triggerClick(triggerAt, isAccent, 0.72);
        }

        // Tôn trọng công tắc 'Tiếng trống mẫu tham khảo' để người học có thể bật nghe ghép hoặc tắt chỉ xem đèn sáng + chấm nhịp ±ms
        if (st.sampleGuideEnabled && cell) {
          const guideVol = (st.padVolume / 100) * 0.65;
          if (cell.bass > 0) cajonAudio.triggerBass(triggerAt, cell.bass === 2 ? 0.96 : 0.76, guideVol);
          if (cell.snare > 0) {
            cajonAudio.triggerSnare(triggerAt, cell.snare === 2 ? 0.96 : 0.76, guideVol, {
              pan: cell.hand === "R" ? 0.18 : -0.18,
            });
          }
          if (cell.ghost > 0) {
            cajonAudio.triggerGhost(triggerAt, guideVol, {
              pan: cell.hand === "R" ? 0.15 : -0.15,
            });
          }
        }

        if (st.hiHatGrooveEnabled) {
          cajonAudio.triggerHiHatGrooveStep(
            triggerAt,
            pos.stepInBar,
            ts,
            st.preset.chordFeel,
            (st.padVolume / 100) * 0.48
          );
        }

        if (cell && (cell.bass > 0 || cell.snare > 0 || cell.ghost > 0)) {
          targetSeqRef.current += 1;
          expectedTargetsRef.current.push({
            id: `ts-${targetSeqRef.current}`,
            time: triggerAt,
            step: pos.stepInBar,
            needsBass: cell.bass > 0,
            needsSnare: cell.snare > 0,
            needsGhost: cell.ghost > 0,
            matched: false,
          });
          const cutoff = nowCtx - 0.5;
          if (expectedTargetsRef.current.length > 48) {
            expectedTargetsRef.current = expectedTargetsRef.current.filter((t) => t.time >= cutoff);
          }
        }

        syncQueue.push({ time: triggerAt, step: pos.stepInBar, bar: pos.barNumber });
        lastScheduledStep = candidateStep;
      }
    };

    let rafId = 0;
    const syncUi = () => {
      const now = ctx.currentTime;
      let latest: (typeof syncQueue)[number] | null = null;
      while (syncQueue.length > 0 && syncQueue[0].time <= now + 0.015) {
        latest = syncQueue.shift() ?? null;
      }
      if (latest) {
        setCountInBeat(0);
        setCurrentStep(latest.step);
        setCurrentBar(latest.bar);
      }
      rafId = requestAnimationFrame(syncUi);
    };

    tickSchedule();
    const timer = window.setInterval(tickSchedule, 25);
    rafId = requestAnimationFrame(syncUi);

    return () => {
      window.clearInterval(timer);
      cancelAnimationFrame(rafId);
      expectedTargetsRef.current = [];
      cajonAudio.stopSustainedVoices();
      setCurrentStep(-1);
    };
  }, [isSongMixActive]);

  useEffect(() => {
    if (!isPlaying && !isSongMixActive) return;
    const id = window.setInterval(() => onTickSecondRef.current(), 1000);
    return () => window.clearInterval(id);
  }, [isPlaying, isSongMixActive]);

  const handleTogglePlay = useCallback(() => {
    if (isPlaying) stopAccompaniment();
    else startAccompaniment();
  }, [isPlaying, startAccompaniment, stopAccompaniment]);

  const handleTapTempo = useCallback(() => {
    const now = performance.now();
    const taps = tapTimesRef.current;
    if (taps.length > 0 && now - taps[taps.length - 1] > 2000) {
      tapTimesRef.current = [];
    }
    tapTimesRef.current.push(now);
    if (tapTimesRef.current.length > 6) {
      tapTimesRef.current.shift();
    }
    setTapFeedback(true);
    window.setTimeout(() => setTapFeedback(false), 140);

    if (tapTimesRef.current.length >= 2) {
      const diffs: number[] = [];
      for (let i = 1; i < tapTimesRef.current.length; i++) {
        diffs.push(tapTimesRef.current[i] - tapTimesRef.current[i - 1]);
      }
      const avgMs = diffs.reduce((acc, d) => acc + d, 0) / diffs.length;
      const measured = Math.round(60000 / avgMs);
      onChangeBpm(Math.max(40, Math.min(180, measured)));
    }
  }, [onChangeBpm]);

  const handleStartGuitarWithMetronome = useCallback(() => {
    setGuitarEnabled(true);
    stateRef.current.guitarEnabled = true;
    if (!isPlaying) {
      startAccompaniment();
    }
  }, [isPlaying, startAccompaniment]);

  const guitarProgression = useMemo(
    () => getGuitarProgression(activeSong?.keyNote, preset.chordFeel),
    [activeSong?.keyNote, preset.chordFeel]
  );

  const strikeZone = useCallback(
    (
      zone: CajonZoneId,
      opts?: { xPct?: number; yPct?: number; velocity?: number }
    ) => {
      if (lowerCoachTimerRef.current !== null) {
        window.clearTimeout(lowerCoachTimerRef.current);
        lowerCoachTimerRef.current = null;
      }
      setLowerZoneCoachTip(false);

      const st = stateRef.current;
      const ctx = cajonAudio.ensureContext();
      const hitTime = ctx.currentTime;
      const velocity = opts?.velocity ?? DYNAMIC_VELOCITY[st.dynamicLevel];
      const isHeel = zone === "bass" && st.heelMuted;

      cajonAudio.triggerZone(zone, velocity, st.padVolume / 100, isHeel);

      const velocityPct = Math.max(25, Math.min(100, Math.round((velocity / 1.12) * 100)));
      setLastStrike({ zone, velocityPct, heel: isHeel });

      // Đánh sáng vùng vừa chạm
      setActiveZones((prev) => ({ ...prev, [zone]: Date.now() }));
      const prevTimer = zoneTimersRef.current[zone];
      if (prevTimer !== undefined) window.clearTimeout(prevTimer);
      zoneTimersRef.current[zone] = window.setTimeout(() => {
        setActiveZones((prev) => {
          const next = { ...prev };
          delete next[zone];
          return next;
        });
      }, 135);

      // Tạo sóng rung chấn đúng tại tọa độ vừa gõ trên mặt gỗ
      impactSeqRef.current += 1;
      const impactId = impactSeqRef.current;
      const def = ZONE_DEFAULT_COORDS[zone];
      const nextImpact: DrumImpact = {
        id: impactId,
        zone,
        xPct: opts?.xPct ?? def.xPct,
        yPct: opts?.yPct ?? def.yPct,
        label: isHeel ? "Bịt gót" : ZONE_LABELS[zone].hitTag,
        velocityPct,
        createdAt: Date.now(),
      };
      setImpacts((prev) => [...prev.slice(-3), nextImpact]);
      const rmTimer = window.setTimeout(() => {
        setImpacts((prev) => prev.filter((item) => item.id !== impactId));
        impactTimersRef.current.delete(rmTimer);
      }, 260);
      impactTimersRef.current.add(rmTimer);

      // Chấm độ chuẩn nhịp nếu đang bật đệm độc lập hoặc đang ghép đồng bộ cùng nhạc bài
      if ((st.isPlaying || st.isSongMixActive) && expectedTargetsRef.current.length > 0) {
        const evaluation = evaluateHitTiming(hitTime, zone, expectedTargetsRef.current);
        if (evaluation.matchedTargetId) {
          const found = expectedTargetsRef.current.find((t) => t.id === evaluation.matchedTargetId);
          if (found) markTargetVoiceMatched(found, zone);
        }
        setLastEval(evaluation);
        setTotalJudged((n) => n + 1);

        if (evaluation.grade === "perfect") {
          setAccurateHits((n) => n + 1);
          setStreak((n) => n + 1);
        } else if (evaluation.grade === "early" || evaluation.grade === "late") {
          setAccurateHits((n) => n + 1);
          setStreak(0);
        } else {
          setStreak(0);
        }

        if (evaluation.offsetMs !== null && evaluation.grade !== "wrong-zone") {
          const offsetVal = evaluation.offsetMs;
          setRecentOffsets((prev) => [...prev.slice(-15), offsetVal]);
        }
      }
    },
    []
  );

  // Bàn phím 2 tay chuẩn vị trí đánh Cajon thật
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (target?.isContentEditable) return;
      if (target?.closest("input, textarea, select")) return;
      if (
        document.querySelector(
          '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"][data-open="true"]'
        )
      ) {
        return;
      }

      const lower = e.key.toLowerCase();

      if (lower === "v" || lower === "n") {
        e.preventDefault();
        heelHeldByKeyRef.current = true;
        setHeelMuted(true);
        return;
      }

      if (e.code === "Space") {
        if (
          target?.closest(
            'button, a[href], [role="button"], [role="switch"], [role="radio"], [role="slider"], [role="combobox"]'
          )
        ) {
          return;
        }
        e.preventDefault();
        if (songSyncBridgeRef.current.isMediaPlaying) {
          songSyncBridgeRef.current.toggleBackingPlay();
        } else {
          handleTogglePlay();
        }
        return;
      }

      if (lower === "m") {
        e.preventDefault();
        setSampleGuideEnabled((prev) => !prev);
        return;
      }

      if (lower === "t") {
        e.preventDefault();
        handleTapTempo();
        return;
      }

      if (e.key === "ArrowRight") {
        if (target?.closest('[role="slider"], [role="radio"], [role="radiogroup"], [role="tab"], [role="tablist"]')) {
          return;
        }
        onChangeBpm(Math.min(180, stateRef.current.bpm + 1));
        return;
      }

      if (e.key === "ArrowLeft") {
        if (target?.closest('[role="slider"], [role="radio"], [role="radiogroup"], [role="tab"], [role="tablist"]')) {
          return;
        }
        onChangeBpm(Math.max(40, stateRef.current.bpm - 1));
        return;
      }

      const mapped = KEY_TO_STRIKE[lower];
      if (mapped) {
        e.preventDefault();
        const baseVel = DYNAMIC_VELOCITY[stateRef.current.dynamicLevel];
        const velocity = e.shiftKey ? Math.min(1.18, baseVel * 1.18) : baseVel;
        strikeZone(mapped.zone, { xPct: mapped.xPct, yPct: mapped.yPct, velocity });
      }
    }

    function handleKeyUp(e: KeyboardEvent) {
      const lower = e.key.toLowerCase();
      if ((lower === "v" || lower === "n") && heelHeldByKeyRef.current) {
        heelHeldByKeyRef.current = false;
        setHeelMuted(false);
      }
    }

    function handleWindowBlur() {
      if (heelHeldByKeyRef.current) {
        heelHeldByKeyRef.current = false;
        setHeelMuted(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleWindowBlur);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleWindowBlur);
    };
  }, [handleTapTempo, handleTogglePlay, onChangeBpm, strikeZone]);

  const grooveSteps = preset.tiers[activeTier].steps;
  const guidedZones = useMemo(() => {
    if (!showZoneGuide || (!isPlaying && !isSongMixActive) || currentStep < 0) {
      return new Set<CajonZoneId>();
    }
    return new Set(getSuggestedZonesForCell(grooveSteps[currentStep]));
  }, [showZoneGuide, isPlaying, isSongMixActive, currentStep, grooveSteps]);

  const grooveSelectOptions = useMemo(
    () =>
      GROOVE_PRESETS.map((g) => ({
        value: g.id,
        label: g.name,
        hint: `${g.timeSignature} · ${g.bpmRange[0]}–${g.bpmRange[1]} BPM`,
      })),
    []
  );

  const accuracyPct = totalJudged > 0 ? Math.round((accurateHits / totalJudged) * 100) : null;
  const tendency = useMemo(() => summarizeTimingTendency(recentOffsets), [recentOffsets]);
  const formattedSessionTime = `${String(Math.floor(activeSeconds / 60)).padStart(2, "0")}:${String(
    activeSeconds % 60
  ).padStart(2, "0")}`;

  return (
    <div className="space-y-4">
      {/* Trình phát nhạc nền bài hát khi chuyển sang tập trên Trống Coro ảo */}
      {activeSong ? (
        <SongBackingPlayer
          song={activeSong}
          grooveFeel={preset.chordFeel}
          timeSignature={preset.timeSignature}
          stepsPerBar={preset.tiers.basic.steps.length}
          currentBpm={bpm}
          isStandalonePlaying={isPlaying}
          guitarEnabled={guitarEnabled}
          localTrack={localBackingTrack}
          onSelectLocalTrack={onSelectLocalBackingTrack}
          onClearLocalTrack={onClearLocalBackingTrack}
          onUpdateSongUrl={onUpdateSongUrl}
          onUpdateSongBeatOffset={onUpdateSongBeatOffset}
          onUpdateSongBpm={onUpdateSongBpm}
          mixWithGroove={songMixWithGroove}
          onChangeMixWithGroove={onChangeSongMixWithGroove}
          mixClickEnabled={songMixClickEnabled}
          onChangeMixClickEnabled={onChangeSongMixClickEnabled}
          onStopStandaloneMetronome={stopAccompaniment}
          onStartGuitarWithMetronome={handleStartGuitarWithMetronome}
          onSyncBridgeChange={setSongSyncBridge}
          onDismissSong={onDismissSong}
          onOpenStudio={onOpenStudio}
          onNotify={onNotify}
        />
      ) : null}

      {/* Khối 1: Chọn điệu luyện tập, tốc độ BPM & dải khuôn nhịp trực tiếp */}
      <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div className="grid min-w-0 flex-1 grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
            <SelectField
              label="Điệu đệm luyện cùng trống Coro ảo"
              value={preset.id}
              options={grooveSelectOptions}
              searchable
              searchPlaceholder="Tìm tên điệu"
              onChange={(nextId) => {
                onSelectGroove(nextId);
                const nextGroove = GROOVE_PRESETS.find((g) => g.id === nextId);
                if (nextGroove) onChangeBpm(nextGroove.defaultBpm);
              }}
            />

            <div className="flex flex-col justify-end">
              <span className="mb-1.5 block text-sm font-medium text-foreground">Nấc bài tập</span>
              <SegmentedControl<GrooveTierKey>
                ariaLabel="Chọn nấc luyện trên trống ảo"
                value={activeTier}
                onChange={onChangeTier}
                options={[
                  { value: "basic", label: "Mẫu gốc" },
                  { value: "variation", label: "Biến thể" },
                  { value: "fill", label: "Câu báo" },
                ]}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <Button
              variant="primary"
              icon={isPlaying ? Square : Play}
              onClick={handleTogglePlay}
              className="min-h-11 min-w-28 flex-1 sm:min-h-10 sm:flex-none"
            >
              {isPlaying ? "Dừng đệm" : "Phát đệm"}
            </Button>

            <Button
              variant="outline"
              onClick={handleTapTempo}
              className={cn("min-h-11 sm:min-h-10", tapFeedback && "bg-button-hover")}
            >
              Tap nhịp
            </Button>

            <div className="flex h-11 shrink-0 items-center justify-between rounded-xl border border-border-strong bg-surface p-1 sm:h-10 sm:justify-center">
              <button
                type="button"
                aria-label="Giảm 1 BPM"
                onClick={() => onChangeBpm(Math.max(40, bpm - 1))}
                className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-foreground/75 outline-hidden transition-colors hover:bg-foreground/5 hover:text-foreground sm:size-8"
              >
                <Minus className="size-4" aria-hidden="true" />
              </button>
              <div className="flex min-w-18 items-baseline justify-center gap-1 px-1.5 tabular-nums">
                <span className="text-base font-semibold text-foreground">{bpm}</span>
                <span className="text-xs text-muted">BPM</span>
              </div>
              <button
                type="button"
                aria-label="Tăng 1 BPM"
                onClick={() => onChangeBpm(Math.min(180, bpm + 1))}
                className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-foreground/75 outline-hidden transition-colors hover:bg-foreground/5 hover:text-foreground sm:size-8"
              >
                <Plus className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {/* Dải hiển thị phách để nhìn khuôn nhịp khi đánh trống */}
        <div className="mt-4 flex flex-col gap-3 border-t border-border pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-foreground">
              Khuôn nhịp {preset.shortName} ({preset.timeSignature})
            </span>
            <div className="flex items-center gap-2 tabular-nums">
              {countInBeat > 0 ? (
                <span className="rounded-full bg-amber-50 px-2.5 py-1 font-medium text-amber-700 ring-1 ring-inset ring-black/5">
                  Đếm vào: {countInBeat}
                </span>
              ) : isSongMixActive ? (
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-medium text-emerald-700 ring-1 ring-inset ring-black/5">
                  Ô nhịp {currentBar} · Đang ghép theo nhạc &amp; chấm nhịp
                </span>
              ) : isPlaying ? (
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-medium text-emerald-700 ring-1 ring-inset ring-black/5">
                  Ô nhịp {currentBar} · Đang chấm nhịp
                </span>
              ) : (
                <span className="text-muted">Chạm trực tiếp lên mặt gỗ Coro hoặc gõ phím để đánh</span>
              )}
            </div>
          </div>

          <div
            className={cn(
              "grid gap-1 font-mono text-xs tabular-nums",
              grooveSteps.length === 16
                ? "grid-cols-8 sm:grid-cols-16"
                : "grid-cols-6 sm:grid-cols-12"
            )}
          >
            {grooveSteps.map((cell, idx) => {
              const isCurrent = currentStep === idx;
              const hasBass = cell.bass > 0;
              const hasSnare = cell.snare > 0;
              const hasGhost = cell.ghost > 0;
              const token = formatStepCellToken(cell, notationMode);
              const compactToken =
                notationMode === "coro"
                  ? hasBass && hasSnare
                    ? "B+S"
                    : hasBass
                      ? "B"
                      : hasSnare
                        ? "S"
                        : hasGhost
                          ? "g"
                          : "·"
                  : token;

              return (
                <div
                  key={`guide-${idx}`}
                  title={token}
                  className={cn(
                    "flex h-8 items-center justify-center rounded-lg px-0.5 text-xs transition-colors",
                    isCurrent
                      ? "bg-primary font-semibold text-primary-foreground"
                      : hasBass
                        ? "bg-primary-light font-semibold text-primary"
                        : hasSnare
                          ? "bg-secondary font-semibold text-foreground"
                          : hasGhost
                            ? "bg-background font-medium text-foreground/75"
                            : "bg-background text-muted"
                  )}
                >
                  {compactToken}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Khối 2: Cây trống gỗ Coro Cajon 3D (trái) & Bộ chỉnh âm sắc + Huấn luyện nhịp (phải) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
        {/* Cột trái: Cây trống gỗ Coro Cajon thật */}
        <section className="flex flex-col rounded-2xl border border-border bg-surface p-4 sm:p-5">
          <header className="mb-3 flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between lg:flex-col xl:flex-row">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-balance text-foreground">
                Trống Coro Cajon mô phỏng
              </h2>
              <p className="mt-0.5 text-xs text-pretty text-muted">
                Vùng đánh tập trung ở nửa trên mặt gỗ: Hi-Hat &amp; Snare sát mép trên, Kick ở 1/3 trên–giữa (10–15 cm dưới mép).
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
              <button
                type="button"
                aria-pressed={showZoneMap}
                onClick={() => setShowZoneMap((prev) => !prev)}
                className={cn(
                  "inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-medium outline-hidden transition-colors",
                  showZoneMap
                    ? "bg-primary text-primary-foreground"
                    : "bg-foreground/5 text-foreground/75 hover:bg-foreground/10 hover:text-foreground"
                )}
              >
                {showZoneMap ? <Check className="size-3.5" aria-hidden="true" /> : null}
                Vùng gõ
              </button>

              <button
                type="button"
                aria-pressed={showSnareXray}
                onClick={() => setShowSnareXray((prev) => !prev)}
                className={cn(
                  "inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-medium outline-hidden transition-colors",
                  showSnareXray
                    ? "bg-primary text-primary-foreground"
                    : "bg-foreground/5 text-foreground/75 hover:bg-foreground/10 hover:text-foreground"
                )}
              >
                {showSnareXray ? <Check className="size-3.5" aria-hidden="true" /> : null}
                Dây Snare
              </button>

              <button
                type="button"
                aria-pressed={showZoneGuide}
                onClick={() => setShowZoneGuide((prev) => !prev)}
                className={cn(
                  "inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-medium outline-hidden transition-colors",
                  showZoneGuide
                    ? "bg-primary text-primary-foreground"
                    : "bg-foreground/5 text-foreground/75 hover:bg-foreground/10 hover:text-foreground"
                )}
              >
                {showZoneGuide ? <Check className="size-3.5" aria-hidden="true" /> : null}
                Sáng nhịp
              </button>
            </div>
          </header>

          {/* Dải phản hồi cú gõ & chấm nhịp tức thì */}
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-background px-3 py-2 text-xs">
            <div className="flex min-w-0 items-center gap-2">
              {lowerZoneCoachTip ? (
                <span className="font-medium text-pretty text-amber-800">
                  Vùng đánh tay chuẩn Coro ở nửa trên: Kick tại 1/3 trên–giữa, Snare sát mép trên (nửa dưới chỉ để đặt gót chân).
                </span>
              ) : lastStrike ? (
                <>
                  <span className="font-semibold text-foreground">
                    {lastStrike.heel ? "Bass Bịt Gót" : ZONE_LABELS[lastStrike.zone].short}
                  </span>
                  <span className="tabular-nums text-muted">
                    Lực {lastStrike.velocityPct}%
                  </span>
                </>
              ) : (
                <span className="text-muted">Chạm mặt gỗ Coro hoặc gõ phím F / J / D / K để đánh thử</span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 tabular-nums">
              {lastEval ? (
                <StatusBadge
                  tone={
                    lastEval.grade === "perfect"
                      ? "success"
                      : lastEval.grade === "early" || lastEval.grade === "late"
                        ? "warning"
                        : "error"
                  }
                  label={lastEval.label}
                />
              ) : null}

              {accuracyPct !== null ? (
                <span className="font-medium text-foreground">
                  Chuẩn {accuracyPct}% · Chuỗi {streak}
                </span>
              ) : null}

              {totalJudged > 0 ? (
                <button
                  type="button"
                  onClick={resetTimingStats}
                  aria-label="Đặt lại điểm chấm nhịp"
                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg px-2 text-xs font-medium text-muted outline-hidden transition-colors hover:bg-foreground/8 hover:text-foreground"
                >
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  Đặt lại
                </button>
              ) : null}
            </div>
          </div>

          {/* Cây trống gỗ Coro Cajon 3D trực quan */}
          <div className="py-1">
            <CoroCajonDrum
              bodySeries={bodySeries}
              woodSeries={woodSeries}
              snareTensionPct={snareTensionPct}
              heelMuted={heelMuted}
              showZoneMap={showZoneMap}
              showKeyHints
              showSnareXray={showSnareXray}
              activeZones={activeZones}
              guidedZones={guidedZones}
              impacts={impacts}
              onStrikeZone={(zone, { xPct, yPct, velocityScale }) => {
                const baseVel = DYNAMIC_VELOCITY[dynamicLevel];
                strikeZone(zone, {
                  xPct,
                  yPct,
                  velocity: Math.max(0.45, Math.min(1.2, baseVel * velocityScale)),
                });
              }}
              onMisplacedLowerTap={handleMisplacedLowerTap}
              onToggleHeel={() => setHeelMuted((prev) => !prev)}
            />
          </div>

          <p className="mt-3 hidden text-center text-xs text-pretty text-muted lg:block">
            Phím 2 tay: F / J (Kick) · D / K (Snare) · E / I (Hi-Hat Đóng) · R / O (Mở) · C (Pedal) · S / L (Ghost) · Q / P (Slap) · G / H (Tone) · A / ; (Hông) · Giữ V (Bịt gót) · T (Tap nhịp) · M (Tiếng mẫu).
          </p>

          {/* Bản đồ nhớ nhanh 4 thế tay chuẩn Coro Cajon (bấm để nghe thử trực tiếp từng vùng) */}
          <div className="mt-4 border-t border-border pt-4">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-foreground">
                Nhớ nhanh 4 thế tay chuẩn Coro (bấm nghe thử)
              </p>
              <span className="text-xs text-muted">Lực từ cổ tay</span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {(
                [
                  {
                    zone: "bass" as CajonZoneId,
                    tag: "B",
                    name: "Kick / Bass",
                    cue: "1/3 trên–giữa · Ngón chụm sát, nảy tay ngay",
                  },
                  {
                    zone: "snare-r" as CajonZoneId,
                    tag: "S",
                    name: "Snare / Slap",
                    cue: "Sát mép trên · Đốt ngón 2–3 thả lỏng",
                  },
                  {
                    zone: "ghost-l" as CajonZoneId,
                    tag: "g",
                    name: "Ghost / Hi-Hat",
                    cue: "Hai góc trên · Đầu ngón chạm < 30% lực",
                  },
                  {
                    zone: "tone" as CajonZoneId,
                    tag: "T",
                    name: "Open Tone / Hông",
                    cue: "Giữa–trên gỗ mộc · Không rè dây snare",
                  },
                ] as const
              ).map((item) => (
                <button
                  key={item.zone}
                  type="button"
                  onClick={() => strikeZone(item.zone)}
                  className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-background p-2.5 text-left outline-hidden transition-colors hover:bg-secondary"
                >
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary-light font-mono text-xs font-semibold text-primary">
                    {item.tag}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-semibold text-foreground">{item.name}</span>
                    <span className="mt-0.5 block text-xs text-pretty text-muted">{item.cue}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Cột phải: Chỉnh mặt gỗ, dây snare & đệm luyện giữ nhịp */}
        <div className="flex flex-col gap-4">
          <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-foreground">
                Cấu hình trống Coro &amp; Âm sắc
              </h2>
              <StatusBadge
                tone={sampleStatus === "ready" ? "success" : "neutral"}
                label={sampleStatus === "ready" ? "Thu âm Studio thật" : "27 mẫu thu âm thật"}
              />
            </div>
            <p className="mt-1 text-xs text-pretty text-muted">
              Chọn kiểu thùng cửa trước S-Series, mặt gỗ thật, độ căng dây snare và không gian vang.
            </p>

            <div className="mt-4 space-y-4">
              {/* Chọn kiểu lỗ thoát âm: S-Series cửa trước vs R-Series lỗ sau */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-foreground">Kiểu thùng trống</span>
                  <span className="text-muted">
                    {bodySeries === "s-series" ? "Lỗ thoát âm cửa trước" : "Lỗ thoát âm mặt sau"}
                  </span>
                </div>
                <SegmentedControl<CajonBodySeries>
                  ariaLabel="Chọn kiểu thùng trống Coro"
                  value={bodySeries}
                  onChange={setBodySeries}
                  options={[
                    { value: "s-series", label: "S-Series · Trước" },
                    { value: "r-series", label: "R-Series · Sau" },
                  ]}
                />
              </div>

              {/* Chọn 3 mẫu gỗ Coro chuẩn thực tế */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-foreground">Mẫu mặt gỗ Coro</span>
                  <span className="text-muted">
                    {bodySeries === "s-series" ? "S" : "R"}-
                    {woodSeries === "walnut"
                      ? "01 Satin Walnut"
                      : woodSeries === "ofram"
                        ? "03 Ofram"
                        : "04 Mahogani"}
                  </span>
                </div>
                <SegmentedControl<CoroWoodSeries>
                  ariaLabel="Chọn mẫu gỗ trống Coro"
                  value={woodSeries}
                  onChange={setWoodSeries}
                  options={[
                    { value: "walnut", label: "Walnut" },
                    { value: "ofram", label: "Ofram" },
                    { value: "mahogani", label: "Mahogani" },
                  ]}
                />
              </div>

              {/* Độ căng dây Snare */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <label htmlFor="snare-tension-slider" className="w-fit cursor-pointer font-medium text-foreground">
                    Dây Snare bên trong
                  </label>
                  <span className="tabular-nums text-muted">
                    {snareTensionPct}% · {getSnareTensionText(snareTensionPct)}
                  </span>
                </div>
                <RangeSlider
                  id="snare-tension-slider"
                  ariaLabel="Điều chỉnh độ căng dây Snare"
                  min={0}
                  max={100}
                  value={snareTensionPct}
                  onChange={setSnareTensionPct}
                />
              </div>

              {/* Không gian phòng */}
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-foreground">
                  Không gian vang âm
                </span>
                <SegmentedControl<CajonRoomPreset>
                  ariaLabel="Chọn không gian âm thanh trống ảo"
                  value={roomPreset}
                  onChange={setRoomPreset}
                  options={[
                    { value: "dry", label: "Khô" },
                    { value: "room", label: "Phòng tập" },
                    { value: "acoustic", label: "Acoustic" },
                  ]}
                />
              </div>

              {/* Mức lực gõ mặc định */}
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-foreground">
                  Mức lực gõ (Dynamic)
                </span>
                <SegmentedControl<DynamicLevel>
                  ariaLabel="Chọn mức lực gõ trống ảo"
                  value={dynamicLevel}
                  onChange={setDynamicLevel}
                  options={[
                    { value: "soft", label: "Nhẹ" },
                    { value: "normal", label: "Chuẩn" },
                    { value: "accent", label: "Mạnh" },
                  ]}
                />
              </div>

              {/* Âm lượng trống ảo */}
              <div className="space-y-1.5 border-t border-border pt-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-foreground">Âm lượng mặt trống</span>
                  <span className="tabular-nums text-muted">{padVolume}%</span>
                </div>
                <div className="flex items-center gap-2">
                  <Volume2 className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
                  <RangeSlider
                    ariaLabel="Âm lượng trống ảo"
                    min={25}
                    max={100}
                    value={padVolume}
                    onChange={setPadVolume}
                  />
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
            <h2 className="mb-3 text-base font-semibold text-balance text-foreground">
              Đệm luyện tập &amp; Đo xu hướng nhịp
            </h2>

            <div className="divide-y divide-border">
              <div className="flex items-center justify-between gap-4 py-2.5 first:pt-0">
                <div className="min-w-0">
                  <p id="lbl-vc-click" className="text-sm font-medium text-foreground">
                    Click đếm nhịp
                  </p>
                  <p className="mt-0.5 text-xs text-pretty text-muted">
                    Giữ khung phách đều khi bạn tự đánh.
                  </p>
                </div>
                <SwitchControl
                  checked={clickEnabled}
                  onChange={setClickEnabled}
                  labelledBy="lbl-vc-click"
                />
              </div>

              <div className="flex items-center justify-between gap-4 py-2.5">
                <div className="min-w-0">
                  <p id="lbl-vc-hihat" className="text-sm font-medium text-foreground">
                    Hi-Hat Cymbal đi band
                  </p>
                  <p className="mt-0.5 text-xs text-pretty text-muted">
                    Bật thêm lá Hi-Hat kim loại giữ phách cùng bộ trống (tắt để nghe thuần tiếng Cajon mộc).
                  </p>
                </div>
                <SwitchControl
                  checked={hiHatGrooveEnabled}
                  onChange={setHiHatGrooveEnabled}
                  labelledBy="lbl-vc-hihat"
                />
              </div>

              <div className="flex items-center justify-between gap-4 py-2.5">
                <div className="min-w-0">
                  <p id="lbl-vc-countin" className="text-sm font-medium text-foreground">
                    Đếm trước 1 ô nhịp (Count-in)
                  </p>
                  <p className="mt-0.5 text-xs text-pretty text-muted">
                    Nghe {getCountInCount(preset.timeSignature)} tiếng đếm để vào phách 1 gọn gàng.
                  </p>
                </div>
                <SwitchControl
                  checked={countInEnabled}
                  onChange={setCountInEnabled}
                  labelledBy="lbl-vc-countin"
                />
              </div>

              <div className="flex items-center justify-between gap-4 py-2.5">
                <div className="min-w-0">
                  <p id="lbl-vc-sample" className="text-sm font-medium text-foreground">
                    Tiếng trống mẫu tham khảo
                  </p>
                  <p className="mt-0.5 text-xs text-pretty text-muted">
                    Bật để nghe mẫu trước, tắt đi để tự đánh hoàn toàn.
                  </p>
                </div>
                <SwitchControl
                  checked={sampleGuideEnabled}
                  onChange={setSampleGuideEnabled}
                  labelledBy="lbl-vc-sample"
                />
              </div>

              <div className="flex items-center justify-between gap-4 py-2.5">
                <div className="min-w-0">
                  <p id="lbl-vc-guitar" className="text-sm font-medium text-foreground">
                    Nhạc đệm Guitar Acoustic
                  </p>
                  <p className="mt-0.5 text-xs text-pretty text-muted">
                    Vòng hợp âm {guitarProgression.displayKey} ({guitarProgression.chordNames.join(" – ")}) khớp điệu để tập cảm giác đi band.
                  </p>
                </div>
                <SwitchControl
                  checked={guitarEnabled}
                  onChange={setGuitarEnabled}
                  labelledBy="lbl-vc-guitar"
                />
              </div>
            </div>

            {/* Phân tích xu hướng chạy/rớt nhịp */}
            <div className="mt-4 rounded-xl bg-background p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-foreground">Phân tích đồng hồ nhịp</span>
                <StatusBadge
                  tone={tendency.tone}
                  label={
                    tendency.tone === "success"
                      ? "Đều nhịp"
                      : tendency.tone === "warning"
                        ? tendency.avgMs < 0
                          ? "Hơi nhanh"
                          : "Hơi chậm"
                        : "Chờ gõ"
                  }
                />
              </div>
              <p className="mt-1.5 text-xs text-pretty text-muted">{tendency.label}</p>
            </div>

            {/* Thời gian tập & lưu nhật ký */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              <div className="flex items-center gap-2.5">
                <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-background text-foreground">
                  <Timer className="size-4" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-xs text-muted">Phiên tập</p>
                  <p className="text-sm font-semibold tabular-nums text-foreground">
                    {formattedSessionTime}
                  </p>
                </div>
              </div>

              <Button
                variant="outline"
                onClick={() => {
                  const minsToAdd = Math.max(1, Math.round(activeSeconds / 60));
                  onLogPracticeMinutes(minsToAdd, `${preset.shortName} (Trống Coro ảo)`, bpm);
                  onResetSeconds();
                }}
              >
                Lưu {Math.max(1, Math.round(activeSeconds / 60))} phút
              </Button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
