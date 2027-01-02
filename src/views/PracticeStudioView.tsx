import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AudioLines,
  Check,
  Download,
  Eraser,
  Hand as HandIcon,
  Mic,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Square,
  Timer,
  Trash2,
  Volume2,
} from "lucide-react";
import { cajonAudio } from "../audio/cajonAudio";
import { CORO_WARMUP_DRILLS, type CoroWarmupDrill } from "../data/curriculum";
import { GROOVE_PRESETS } from "../data/grooves";
import { getGuitarProgression } from "../utils/chords";
import {
  getNextAbsoluteStepAtMediaTime,
  getSongGridPositionForStep,
  mediaSecToAudioCtxTime,
  readSmoothedMediaSec,
} from "../utils/songSync";
import { formatStepsNotation } from "../utils/text";
import type {
  GroovePreset,
  GrooveTierKey,
  NotationMode,
  RecordedTake,
  StepCell,
  StudioContextSong,
  StudioLaunchRequest,
  TimeSignature,
} from "../types/cajon";
import {
  SongBackingPlayer,
  type LocalBackingTrack,
  type SongSyncBridge,
} from "../components/SongBackingPlayer";
import { Button, IconButton, cn } from "../components/ui/Button";
import { SelectField } from "../components/ui/SelectField";
import { SegmentedControl } from "../components/ui/SegmentedControl";
import { RangeSlider } from "../components/ui/RangeSlider";
import { SwitchControl } from "../components/ui/StatusBadge";

interface PracticeStudioViewProps {
  selectedGrooveId: string;
  onSelectGroove: (grooveId: string) => void;
  bpm: number;
  onChangeBpm: (nextBpm: number) => void;
  activeTier: GrooveTierKey;
  onChangeTier: (tier: GrooveTierKey) => void;
  notationMode: NotationMode;
  onChangeNotationMode: (mode: NotationMode) => void;
  launchRequest?: StudioLaunchRequest | null;
  onConsumeLaunchRequest?: () => void;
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
  activeSeconds: number;
  onTickSecond: () => void;
  onResetSeconds: () => void;
  takes: RecordedTake[];
  onAddTake: (take: RecordedTake) => void;
  onDeleteTake: (id: string) => void;
  onLogPracticeMinutes: (minutes: number, grooveName: string, bpm: number) => void;
  onOpenVirtualCajon?: () => void;
  onNotify: (message: string, detail?: string, tone?: "success" | "info") => void;
}

interface ScheduledUiEvent {
  time: number;
  step: number;
  bar: number;
  isCountIn: boolean;
  countInBeat: number;
  isGapBar: boolean;
  tierPlaying: GrooveTierKey;
  autoBpm?: number;
}

function getStepLabel(index: number, timeSignature: TimeSignature): string {
  if (timeSignature === "6/8") {
    const labels68 = ["1", "&", "2", "&", "3", "&", "4", "&", "5", "&", "6", "&"];
    return labels68[index] ?? "";
  }
  const beat = Math.floor(index / 4) + 1;
  const sub = index % 4;
  if (sub === 0) return String(beat);
  if (sub === 1) return "e";
  if (sub === 2) return "&";
  return "a";
}

function getCountInCount(timeSignature: TimeSignature): number {
  if (timeSignature === "3/4") return 3;
  if (timeSignature === "6/8") return 6;
  return 4;
}

function cloneSteps(steps: StepCell[]): StepCell[] {
  return steps.map((cell) => ({ ...cell }));
}

export function PracticeStudioView({
  selectedGrooveId,
  onSelectGroove,
  bpm,
  onChangeBpm,
  activeTier,
  onChangeTier,
  notationMode,
  onChangeNotationMode,
  launchRequest,
  onConsumeLaunchRequest,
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
  activeSeconds,
  onTickSecond,
  onResetSeconds,
  takes,
  onAddTake,
  onDeleteTake,
  onLogPracticeMinutes,
  onOpenVirtualCajon,
  onNotify,
}: PracticeStudioViewProps) {
  const preset: GroovePreset = useMemo(
    () => GROOVE_PRESETS.find((g) => g.id === selectedGrooveId) ?? GROOVE_PRESETS[0],
    [selectedGrooveId]
  );

  const [showSticking, setShowSticking] = useState(true);
  const [autoFill3Plus1, setAutoFill3Plus1] = useState(false);

  // Tùy chọn âm thanh & luyện band
  const [cajonEnabled, setCajonEnabled] = useState(true);
  const [hiHatEnabled, setHiHatEnabled] = useState(false);
  const [clickEnabled, setClickEnabled] = useState(true);
  const [guitarEnabled, setGuitarEnabled] = useState(false);
  const [countInEnabled, setCountInEnabled] = useState(true);
  const [cajonVolume, setCajonVolume] = useState(85);
  const [clickVolume, setClickVolume] = useState(75);

  // Gap Click & Tăng tốc tự động
  const [gapClickEnabled, setGapClickEnabled] = useState(false);
  const [gapMode, setGapMode] = useState<"3-1" | "2-2">("3-1");
  const [speedTrainerEnabled, setSpeedTrainerEnabled] = useState(false);
  const [speedStepBpm, setSpeedStepBpm] = useState(3);
  const [speedTargetBpm, setSpeedTargetBpm] = useState(() =>
    Math.min(160, Math.max(preset.bpmRange[1], bpm + 16))
  );
  const [speedTargetInput, setSpeedTargetInput] = useState(() =>
    String(Math.min(160, Math.max(preset.bpmRange[1], bpm + 16)))
  );

  // Lưới bước đang chỉnh sửa (khởi tạo từ preset + tier)
  const [editableSteps, setEditableSteps] = useState<StepCell[]>(() =>
    cloneSteps(preset.tiers[activeTier].steps)
  );
  const [isCustomPattern, setIsCustomPattern] = useState(false);
  const [activeWarmupId, setActiveWarmupId] = useState<string | null>(null);
  const pendingWarmupIdRef = useRef<string | null>(null);
  const lastLaunchSeqRef = useRef<number>(0);

  // Đồng bộ lưới khi đổi điệu hoặc đổi nấc (bảo toàn bài khởi động nếu vừa chuyển về 4/4 để nạp bài khởi động)
  useEffect(() => {
    if (pendingWarmupIdRef.current) {
      const drill = CORO_WARMUP_DRILLS.find((d) => d.id === pendingWarmupIdRef.current);
      if (drill && preset.timeSignature === "4/4") {
        pendingWarmupIdRef.current = null;
        setEditableSteps(cloneSteps(drill.steps));
        setIsCustomPattern(true);
        setActiveWarmupId(drill.id);
        return;
      }
    }
    setEditableSteps(cloneSteps(preset.tiers[activeTier].steps));
    setIsCustomPattern(false);
    setActiveWarmupId(null);
  }, [preset, activeTier]);

  const onConsumeLaunchRequestRef = useRef(onConsumeLaunchRequest);
  onConsumeLaunchRequestRef.current = onConsumeLaunchRequest;

  // Áp dụng cấu hình bài tập tự động khi nhảy từ Giáo trình 12 buổi hoặc Lộ trình 4 chặng
  useEffect(() => {
    if (!launchRequest || launchRequest.seq === lastLaunchSeqRef.current) return;
    lastLaunchSeqRef.current = launchRequest.seq;
    const opts = launchRequest.options;

    if (opts.autoFill3Plus1 !== undefined) setAutoFill3Plus1(opts.autoFill3Plus1);
    if (opts.gapClickEnabled !== undefined) setGapClickEnabled(opts.gapClickEnabled);
    if (opts.guitarEnabled !== undefined) setGuitarEnabled(opts.guitarEnabled);
    if (opts.cajonEnabled !== undefined) setCajonEnabled(opts.cajonEnabled);

    if (opts.warmupDrillId) {
      const drill = CORO_WARMUP_DRILLS.find((d) => d.id === opts.warmupDrillId);
      if (drill) {
        setAutoFill3Plus1(false);
        setShowSticking(true);
        if (preset.timeSignature !== "4/4") {
          pendingWarmupIdRef.current = drill.id;
          onSelectGroove("pop-basic");
        } else {
          pendingWarmupIdRef.current = null;
          setEditableSteps(cloneSteps(drill.steps));
          setIsCustomPattern(true);
          setActiveWarmupId(drill.id);
        }
      }
    }
    onConsumeLaunchRequestRef.current?.();
  }, [launchRequest, preset.timeSignature, onSelectGroove]);

  // Đặt lại vị trí nhịp & đích Speed Trainer khi chuyển sang điệu khác
  useEffect(() => {
    stepIndexRef.current = 0;
    barIndexRef.current = 0;
    countInRemainingRef.current = 0;
    uiQueueRef.current = [];
    setCurrentStep(-1);
    setCountInBeatDisplay(0);
    setCurrentBarDisplay(1);
    setIsInGapBar(false);
    const suggested = Math.min(160, Math.max(preset.bpmRange[1], preset.defaultBpm + 16));
    setSpeedTargetBpm(suggested);
  }, [preset]);

  useEffect(() => {
    setSpeedTargetInput(String(speedTargetBpm));
  }, [speedTargetBpm]);

  useEffect(() => {
    if (bpm > speedTargetBpm) {
      setSpeedTargetBpm(bpm);
    }
  }, [bpm, speedTargetBpm]);

  // Trạng thái phát nhạc độc lập & trạng thái ghép khóa pha theo nhạc bài hát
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

  const [currentStep, setCurrentStep] = useState<number>(-1);
  const [currentBarDisplay, setCurrentBarDisplay] = useState(1);
  const [countInBeatDisplay, setCountInBeatDisplay] = useState<number>(0);
  const [isInGapBar, setIsInGapBar] = useState(false);
  const [playingTierDisplay, setPlayingTierDisplay] = useState<GrooveTierKey>(activeTier);

  useEffect(() => {
    if (!isPlaying && !isSongMixActive) {
      setPlayingTierDisplay(activeTier);
    }
  }, [activeTier, isPlaying, isSongMixActive]);

  // Tap tempo
  const tapTimesRef = useRef<number[]>([]);
  const [tapFeedback, setTapFeedback] = useState(false);

  const [showPadPanel, setShowPadPanel] = useState(false);

  // Ghi âm tự kiểm
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [micLevel, setMicLevel] = useState(0);
  const [micError, setMicError] = useState<string>("");
  const [playingTakeId, setPlayingTakeId] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const micRafRef = useRef<number>(0);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const recordStartRef = useRef<number>(0);
  const recordBtnRef = useRef<HTMLButtonElement>(null);
  const liveBpmRef = useRef(bpm);
  useEffect(() => {
    liveBpmRef.current = bpm;
  }, [bpm]);

  const onTickSecondRef = useRef(onTickSecond);
  onTickSecondRef.current = onTickSecond;
  const onChangeBpmRef = useRef(onChangeBpm);
  onChangeBpmRef.current = onChangeBpm;
  const onAddTakeRef = useRef(onAddTake);
  onAddTakeRef.current = onAddTake;

  // Tham chiếu cho Lookahead Scheduler
  const schedulerStateRef = useRef({
    bpm,
    preset,
    activeTier,
    editableSteps,
    isCustomPattern,
    autoFill3Plus1,
    cajonEnabled,
    hiHatEnabled,
    clickEnabled,
    guitarEnabled,
    songKeyNote: activeSong?.keyNote,
    cajonVolume,
    clickVolume,
    gapClickEnabled,
    gapMode,
    speedTrainerEnabled,
    speedStepBpm,
    speedTargetBpm,
  });

  schedulerStateRef.current = {
    bpm,
    preset,
    activeTier,
    editableSteps,
    isCustomPattern,
    autoFill3Plus1,
    cajonEnabled,
    hiHatEnabled,
    clickEnabled,
    guitarEnabled,
    songKeyNote: activeSong?.keyNote,
    cajonVolume,
    clickVolume,
    gapClickEnabled,
    gapMode,
    speedTrainerEnabled,
    speedStepBpm,
    speedTargetBpm,
  };

  const nextNoteTimeRef = useRef(0);
  const stepIndexRef = useRef(0);
  const barIndexRef = useRef(0);
  const countInRemainingRef = useRef(0);
  const timerIdRef = useRef<number | null>(null);
  const uiRafRef = useRef<number>(0);
  const uiQueueRef = useRef<ScheduledUiEvent[]>([]);

  const stopPlayback = useCallback(() => {
    if (timerIdRef.current !== null) {
      window.clearInterval(timerIdRef.current);
      timerIdRef.current = null;
    }
    if (uiRafRef.current) {
      cancelAnimationFrame(uiRafRef.current);
      uiRafRef.current = 0;
    }
    uiQueueRef.current = [];
    cajonAudio.stopSustainedVoices();
    setIsPlaying(false);
    setCurrentStep(-1);
    setCountInBeatDisplay(0);
    setIsInGapBar(false);
  }, []);

  const startPlayback = useCallback(() => {
    const ctx = cajonAudio.ensureContext();
    stopPlayback();

    const s = schedulerStateRef.current;
    liveBpmRef.current = s.bpm;
    stepIndexRef.current = 0;
    barIndexRef.current = 0;
    countInRemainingRef.current = countInEnabled ? getCountInCount(s.preset.timeSignature) : 0;
    nextNoteTimeRef.current = ctx.currentTime + 0.05;
    uiQueueRef.current = [];
    setCurrentBarDisplay(1);
    setIsPlaying(true);

    const scheduleStep = () => {
      const state = schedulerStateRef.current;
      const stepsPerBar = state.preset.tiers.basic.steps.length;
      const ts = state.preset.timeSignature;

      // Chống dồn phát hàng loạt phách cũ khi người dùng chuyển tab trình duyệt rồi quay lại
      if (nextNoteTimeRef.current < ctx.currentTime - 0.15) {
        nextNoteTimeRef.current = ctx.currentTime + 0.04;
      }

      while (nextNoteTimeRef.current < ctx.currentTime + 0.11) {
        const time = nextNoteTimeRef.current;
        const currentLiveBpm = liveBpmRef.current;

        // 1. Pha đếm trước 1 ô nhịp (Count-in)
        if (countInRemainingRef.current > 0) {
          const totalCount = getCountInCount(ts);
          const beatNum = totalCount - countInRemainingRef.current + 1;
          const isCountAccent = ts === "6/8" ? beatNum === 1 || beatNum === 4 : beatNum === 1;
          cajonAudio.triggerClick(time, isCountAccent, Math.max(0.5, state.clickVolume / 100));

          uiQueueRef.current.push({
            time,
            step: -1,
            bar: 0,
            isCountIn: true,
            countInBeat: beatNum,
            isGapBar: false,
            tierPlaying: state.activeTier,
          });

          countInRemainingRef.current -= 1;
          const countStepDur =
            ts === "6/8" ? 60 / (currentLiveBpm * 3) : 60 / currentLiveBpm;
          nextNoteTimeRef.current += countStepDur;
          continue;
        }

        // 2. Xác định ô nhịp hiện tại, chế độ 3 + 1 Câu báo, Gap Click và Speed Trainer
        const barIdx = barIndexRef.current;
        const stepIdx = stepIndexRef.current % stepsPerBar;

        let activeBpmForStep = currentLiveBpm;
        let autoBpmUpdate: number | undefined;
        if (
          state.speedTrainerEnabled &&
          stepIdx === 0 &&
          barIdx > 0 &&
          barIdx % 4 === 0 &&
          currentLiveBpm < state.speedTargetBpm
        ) {
          const next = Math.min(state.speedTargetBpm, currentLiveBpm + state.speedStepBpm);
          if (next !== currentLiveBpm) {
            activeBpmForStep = next;
            liveBpmRef.current = next;
            autoBpmUpdate = next;
          }
        }

        const isGapBarNow =
          state.gapClickEnabled &&
          (state.gapMode === "3-1" ? barIdx % 4 === 3 : barIdx % 4 >= 2);

        const useFillNow = state.autoFill3Plus1 && barIdx % 4 === 3;
        const playingTier: GrooveTierKey = useFillNow ? "fill" : state.activeTier;

        const barSteps = useFillNow
          ? state.preset.tiers.fill.steps
          : state.isCustomPattern
            ? state.editableSteps
            : state.preset.tiers[playingTier].steps;
        const cell = barSteps[stepIdx] ?? { bass: 0, snare: 0, ghost: 0, hand: "" };

        // Click Metronome (tắt ở ô Gap Click)
        const isBeatStep =
          ts === "6/8" ? stepIdx % 2 === 0 : stepIdx % 4 === 0;
        if (state.clickEnabled && !isGapBarNow && isBeatStep) {
          const isAccent =
            ts === "6/8" ? stepIdx === 0 || stepIdx === 6 : stepIdx === 0;
          cajonAudio.triggerClick(time, isAccent, state.clickVolume / 100);
        }

        // Tiếng Cajon mẫu (tắt cùng Click ở ô Gap Click để tự kiểm tra đồng hồ nhịp)
        if (state.cajonEnabled && !isGapBarNow) {
          const cVol = state.cajonVolume / 100;
          if (cell.bass > 0) {
            cajonAudio.triggerBass(time, cell.bass === 2 ? 1.05 : 0.78, cVol);
          }
          if (cell.snare > 0) {
            cajonAudio.triggerSnare(time, cell.snare === 2 ? 1.05 : 0.78, cVol);
          }
          if (cell.ghost > 0) {
            cajonAudio.triggerGhost(time, cVol);
          }
        }

        // Tiếng Hi-Hat Cymbal Acoustic đi band (tắt ở ô Gap Click)
        if (state.hiHatEnabled && !isGapBarNow) {
          cajonAudio.triggerHiHatGrooveStep(
            time,
            stepIdx,
            ts,
            state.preset.chordFeel,
            (state.cajonVolume / 100) * 0.48
          );
        }

        // Tiếng Guitar acoustic đệm mẫu (tắt ở ô Gap Click để không lộ nhịp)
        if (state.guitarEnabled && !isGapBarNow) {
          cajonAudio.triggerGuitarChord(
            time,
            barIdx,
            stepIdx,
            ts,
            state.preset.chordFeel,
            0.52,
            state.songKeyNote
          );
        }

        uiQueueRef.current.push({
          time,
          step: stepIdx,
          bar: barIdx + 1,
          isCountIn: false,
          countInBeat: 0,
          isGapBar: isGapBarNow,
          tierPlaying: playingTier,
          autoBpm: autoBpmUpdate,
        });

        const stepDurNow =
          ts === "6/8"
            ? 60 / (activeBpmForStep * 6)
            : 60 / (activeBpmForStep * 4);
        nextNoteTimeRef.current += stepDurNow;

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
      const queue = uiQueueRef.current;
      let latest: ScheduledUiEvent | null = null;
      while (queue.length > 0 && queue[0].time <= now + 0.015) {
        latest = queue.shift() ?? null;
      }
      if (latest) {
        if (latest.isCountIn) {
          setCountInBeatDisplay(latest.countInBeat);
          setCurrentStep(-1);
          setIsInGapBar(false);
        } else {
          setCountInBeatDisplay(0);
          setCurrentStep(latest.step);
          setCurrentBarDisplay(latest.bar);
          setIsInGapBar(latest.isGapBar);
          setPlayingTierDisplay(latest.tierPlaying);
          if (latest.autoBpm !== undefined) {
            onChangeBpmRef.current(latest.autoBpm);
          }
        }
      }
      uiRafRef.current = requestAnimationFrame(syncUi);
    };

    timerIdRef.current = window.setInterval(scheduleStep, 25);
    uiRafRef.current = requestAnimationFrame(syncUi);
  }, [countInEnabled, stopPlayback]);

  useEffect(() => {
    return () => {
      stopPlayback();
      if (audioPlayerRef.current) {
        audioPlayerRef.current.pause();
        audioPlayerRef.current = null;
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
      if (micSourceRef.current) {
        micSourceRef.current.disconnect();
        micSourceRef.current = null;
      }
      if (micStreamRef.current) {
        micStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (micRafRef.current) {
        cancelAnimationFrame(micRafRef.current);
      }
    };
  }, [stopPlayback]);

  // Khi bật Ghép trống mẫu + Nhạc trong Phòng tập, tự bật tiếng Cajon mẫu 1 lần nếu đang tắt (vẫn cho tắt lại thủ công)
  const prevMixRef = useRef(false);
  useEffect(() => {
    if (songMixWithGroove && !prevMixRef.current) {
      setCajonEnabled(true);
    }
    prevMixRef.current = songMixWithGroove;
  }, [songMixWithGroove]);

  // Bộ lập lịch khóa pha theo nhạc bài (khi bật Ghép trống mẫu + Nhạc trong SongBackingPlayer)
  useEffect(() => {
    if (!isSongMixActive) return;

    const ctx = cajonAudio.ensureContext();
    let lastScheduledStep: number | null = null;
    let lastEpoch = -1;
    let lastPresetId = schedulerStateRef.current.preset.id;
    let lastBpm = schedulerStateRef.current.bpm;
    const syncQueue: Array<{
      time: number;
      step: number;
      bar: number;
      tierPlaying: GrooveTierKey;
    }> = [];

    const tickSchedule = () => {
      const bridge = songSyncBridgeRef.current;
      const state = schedulerStateRef.current;
      const anchor = bridge.getSmoothedAnchor();
      if (!anchor) return;

      const ts = state.preset.timeSignature;
      const stepsPerBar = state.preset.tiers.basic.steps.length;
      const nowCtx = ctx.currentTime;
      const nowMedia = readSmoothedMediaSec(anchor, nowCtx);

      const needReset =
        lastScheduledStep === null ||
        bridge.syncEpoch !== lastEpoch ||
        state.preset.id !== lastPresetId ||
        state.bpm !== lastBpm;

      if (needReset) {
        lastEpoch = bridge.syncEpoch;
        lastPresetId = state.preset.id;
        lastBpm = state.bpm;
        syncQueue.length = 0;
        const firstStep = getNextAbsoluteStepAtMediaTime(
          nowMedia,
          bridge.beatOffsetSec,
          state.bpm,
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
          state.bpm,
          ts,
          stepsPerBar
        );
        const scheduledAudioTime = mediaSecToAudioCtxTime(pos.stepMediaSec, anchor);

        if (scheduledAudioTime > nowCtx + 0.11) {
          break;
        }
        if (scheduledAudioTime < nowCtx - 0.045) {
          lastScheduledStep = candidateStep;
          continue;
        }

        const triggerAt = Math.max(nowCtx, scheduledAudioTime);
        const useFillNow = state.autoFill3Plus1 && pos.barIndex === 3;
        const playingTier: GrooveTierKey = useFillNow ? "fill" : state.activeTier;
        const barSteps = useFillNow
          ? state.preset.tiers.fill.steps
          : state.isCustomPattern
            ? state.editableSteps
            : state.preset.tiers[playingTier].steps;
        const cell = barSteps[pos.stepInBar] ?? { bass: 0, snare: 0, ghost: 0, hand: "" };

        const isBeatStep = ts === "6/8" ? pos.stepInBar % 2 === 0 : pos.stepInBar % 4 === 0;
        if (bridge.mixClickEnabled && isBeatStep) {
          const isAccent = ts === "6/8" ? pos.stepInBar === 0 || pos.stepInBar === 6 : pos.stepInBar === 0;
          cajonAudio.triggerClick(triggerAt, isAccent, state.clickVolume / 100);
        }

        if (state.cajonEnabled) {
          const cVol = state.cajonVolume / 100;
          if (cell.bass > 0) {
            cajonAudio.triggerBass(triggerAt, cell.bass === 2 ? 1.05 : 0.78, cVol);
          }
          if (cell.snare > 0) {
            cajonAudio.triggerSnare(triggerAt, cell.snare === 2 ? 1.05 : 0.78, cVol);
          }
          if (cell.ghost > 0) {
            cajonAudio.triggerGhost(triggerAt, cVol);
          }
        }

        if (state.hiHatEnabled) {
          cajonAudio.triggerHiHatGrooveStep(
            triggerAt,
            pos.stepInBar,
            ts,
            state.preset.chordFeel,
            (state.cajonVolume / 100) * 0.48
          );
        }

        syncQueue.push({
          time: triggerAt,
          step: pos.stepInBar,
          bar: pos.barNumber,
          tierPlaying: playingTier,
        });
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
        setCountInBeatDisplay(0);
        setIsInGapBar(false);
        setCurrentStep(latest.step);
        setCurrentBarDisplay(latest.bar);
        setPlayingTierDisplay(latest.tierPlaying);
      }
      rafId = requestAnimationFrame(syncUi);
    };

    tickSchedule();
    const timer = window.setInterval(tickSchedule, 25);
    rafId = requestAnimationFrame(syncUi);

    return () => {
      window.clearInterval(timer);
      cancelAnimationFrame(rafId);
      cajonAudio.stopSustainedVoices();
      setCurrentStep(-1);
    };
  }, [isSongMixActive]);

  // Đếm giây tập thực tế khi đang phát (độc lập hoặc ghép theo nhạc bài)
  useEffect(() => {
    if (!isPlaying && !isSongMixActive) return;
    const id = window.setInterval(() => {
      onTickSecondRef.current();
    }, 1000);
    return () => window.clearInterval(id);
  }, [isPlaying, isSongMixActive]);

  const handleTogglePlay = useCallback(() => {
    if (isPlaying) stopPlayback();
    else startPlayback();
  }, [isPlaying, startPlayback, stopPlayback]);

  const handleStartGuitarWithMetronome = useCallback(() => {
    setGuitarEnabled(true);
    schedulerStateRef.current.guitarEnabled = true;
    if (!isPlaying) {
      startPlayback();
    }
  }, [isPlaying, startPlayback]);

  const guitarProgression = useMemo(
    () => getGuitarProgression(activeSong?.keyNote, preset.chordFeel),
    [activeSong?.keyNote, preset.chordFeel]
  );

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
      const clamped = Math.max(40, Math.min(180, measured));
      onChangeBpm(clamped);
    }
  }, [onChangeBpm]);

  // Phím tắt cho người tập bằng laptop
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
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

      const isInteractiveFocus = Boolean(
        target?.closest(
          'button, a[href], [role="button"], [role="switch"], [role="radio"], [role="tab"], [role="slider"], [role="combobox"]'
        )
      );

      if (e.code === "Space") {
        if (e.repeat || isInteractiveFocus) return;
        e.preventDefault();
        if (songSyncBridgeRef.current.isMediaPlaying) {
          songSyncBridgeRef.current.toggleBackingPlay();
        } else {
          handleTogglePlay();
        }
      } else if (e.key.toLowerCase() === "t") {
        if (e.repeat) return;
        e.preventDefault();
        handleTapTempo();
      } else if (e.key.toLowerCase() === "m") {
        if (e.repeat) return;
        e.preventDefault();
        setCajonEnabled((prev) => !prev);
      } else if (e.key.toLowerCase() === "g") {
        if (e.repeat) return;
        e.preventDefault();
        setGapClickEnabled((prev) => !prev);
      } else if (e.key === "ArrowRight") {
        if (target?.closest('[role="slider"], [role="radio"], [role="radiogroup"], [role="tab"], [role="tablist"]')) {
          return;
        }
        onChangeBpm(Math.min(180, bpm + 1));
      } else if (e.key === "ArrowLeft") {
        if (target?.closest('[role="slider"], [role="radio"], [role="radiogroup"], [role="tab"], [role="tablist"]')) {
          return;
        }
        onChangeBpm(Math.max(40, bpm - 1));
      } else if (showPadPanel && !e.repeat) {
        const lower = e.key.toLowerCase();
        if (lower === "f" || lower === "j") {
          cajonAudio.triggerZone("bass", 1, cajonVolume / 100);
        } else if (lower === "d") {
          cajonAudio.triggerZone("snare-l", 1, cajonVolume / 100);
        } else if (lower === "k") {
          cajonAudio.triggerZone("snare-r", 1, cajonVolume / 100);
        } else if (lower === "s") {
          cajonAudio.triggerZone("ghost-l", 1, cajonVolume / 100);
        } else if (lower === "l") {
          cajonAudio.triggerZone("ghost-r", 1, cajonVolume / 100);
        }
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [bpm, cajonVolume, handleTapTempo, handleTogglePlay, onChangeBpm, showPadPanel]);

  const toggleGridCell = (stepIndex: number, row: "bass" | "snare" | "ghost") => {
    setEditableSteps((prev) => {
      const next = cloneSteps(prev);
      const cell = next[stepIndex];
      if (!cell) return prev;

      if (row === "bass") {
        cell.bass = cell.bass === 0 ? 2 : cell.bass === 2 ? 1 : 0;
        if (cell.bass > 0) {
          cajonAudio.triggerBass(undefined, cell.bass === 2 ? 1 : 0.78, cajonVolume / 100);
        }
      } else if (row === "snare") {
        cell.snare = cell.snare === 0 ? 2 : cell.snare === 2 ? 1 : 0;
        if (cell.snare > 0) {
          cajonAudio.triggerSnare(undefined, cell.snare === 2 ? 1 : 0.78, cajonVolume / 100);
        }
      } else {
        cell.ghost = cell.ghost === 0 ? 1 : 0;
        if (cell.ghost > 0) {
          cajonAudio.triggerGhost(undefined, cajonVolume / 100);
        }
      }

      if (cell.bass === 0 && cell.snare === 0 && cell.ghost === 0) {
        cell.hand = "";
      } else if (!cell.hand) {
        cell.hand = stepIndex % 2 === 0 ? "R" : "L";
      }
      return next;
    });
    setIsCustomPattern(true);
    setActiveWarmupId(null);
  };

  const hasAnyStepHit = useMemo(
    () => editableSteps.some((c) => c.bass > 0 || c.snare > 0 || c.ghost > 0),
    [editableSteps]
  );

  const clearPattern = () => {
    setEditableSteps((prev) =>
      prev.map(() => ({ bass: 0, snare: 0, ghost: 0, hand: "" }))
    );
    setIsCustomPattern(true);
    setActiveWarmupId(null);
    onNotify("Đã xoá trắng lưới nhịp", "Chạm từng ô để tự ghép câu trống mới.");
  };

  const resetPatternToPreset = () => {
    pendingWarmupIdRef.current = null;
    setEditableSteps(cloneSteps(preset.tiers[activeTier].steps));
    setIsCustomPattern(false);
    setActiveWarmupId(null);
    onNotify("Đã khôi phục mẫu gốc", `${preset.shortName} · ${activeTier === "basic" ? "Mẫu gốc" : activeTier === "variation" ? "Biến thể" : "Câu báo"}`);
  };

  const handleLoadWarmupDrill = (drill: CoroWarmupDrill) => {
    onChangeBpm(drill.recommendedBpm);
    setAutoFill3Plus1(false);
    setShowSticking(true);
    if (preset.timeSignature !== "4/4") {
      pendingWarmupIdRef.current = drill.id;
      onSelectGroove("pop-basic");
    } else {
      pendingWarmupIdRef.current = null;
      setEditableSteps(cloneSteps(drill.steps));
      setIsCustomPattern(true);
      setActiveWarmupId(drill.id);
    }
    onNotify(`Đã nạp bài khởi động: ${drill.name}`, `${drill.recommendedBpm} BPM · ${drill.stickingHint}`, "success");
  };

  const activeWarmupDrill = useMemo(
    () => (activeWarmupId ? CORO_WARMUP_DRILLS.find((d) => d.id === activeWarmupId) ?? null : null),
    [activeWarmupId]
  );

  // Ghi âm tự kiểm bằng MediaRecorder
  const startRecording = async () => {
    setMicError("");
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setMicError("Trình duyệt hiện tại không hỗ trợ ghi âm micro.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      micStreamRef.current = stream;

      const ctx = cajonAudio.ensureContext();
      const source = ctx.createMediaStreamSource(stream);
      micSourceRef.current = source;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const dataArr = new Uint8Array(analyser.frequencyBinCount);

      const updateMeter = () => {
        analyser.getByteTimeDomainData(dataArr);
        let maxDev = 0;
        for (let i = 0; i < dataArr.length; i++) {
          const dev = Math.abs(dataArr[i] - 128);
          if (dev > maxDev) maxDev = dev;
        }
        setMicLevel(Math.min(100, Math.round((maxDev / 64) * 100)));
        micRafRef.current = requestAnimationFrame(updateMeter);
      };
      micRafRef.current = requestAnimationFrame(updateMeter);

      const chunks: BlobPart[] = [];
      let chosenMime = "";
      if (typeof MediaRecorder !== "undefined" && typeof MediaRecorder.isTypeSupported === "function") {
        const candidates = [
          "audio/webm;codecs=opus",
          "audio/webm",
          "audio/mp4",
          "audio/ogg;codecs=opus",
        ];
        chosenMime = candidates.find((c) => MediaRecorder.isTypeSupported(c)) ?? "";
      }
      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);
      const resolvedMime = recorder.mimeType || chosenMime || "audio/webm";
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: resolvedMime });
        const url = URL.createObjectURL(blob);
        const durationSec = Math.max(1, Math.round((Date.now() - recordStartRef.current) / 1000));
        const liveGrooveName = schedulerStateRef.current.preset.shortName;
        const liveBpm = liveBpmRef.current;
        const newTake: RecordedTake = {
          id: `take-${Date.now()}`,
          title: `${liveGrooveName} (${liveBpm} BPM)`,
          createdAt: new Date().toLocaleTimeString("vi-VN", {
            hour: "2-digit",
            minute: "2-digit",
          }),
          durationSec,
          bpm: liveBpm,
          url,
          mimeType: resolvedMime,
        };
        onAddTakeRef.current(newTake);
        setMicLevel(0);
      };

      recordStartRef.current = Date.now();
      setRecordSeconds(0);
      recorder.start();
      setIsRecording(true);
    } catch {
      if (micSourceRef.current) {
        micSourceRef.current.disconnect();
        micSourceRef.current = null;
      }
      if (micStreamRef.current) {
        micStreamRef.current.getTracks().forEach((t) => t.stop());
        micStreamRef.current = null;
      }
      if (micRafRef.current) {
        cancelAnimationFrame(micRafRef.current);
        micRafRef.current = 0;
      }
      setMicLevel(0);
      setMicError(
        "Không truy cập được micro. Hãy cấp quyền Micro cho trình duyệt rồi bấm thử lại."
      );
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    if (micSourceRef.current) {
      micSourceRef.current.disconnect();
      micSourceRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (micRafRef.current) {
      cancelAnimationFrame(micRafRef.current);
      micRafRef.current = 0;
    }
    setIsRecording(false);
  };

  useEffect(() => {
    if (!isRecording) return;
    const id = window.setInterval(() => {
      setRecordSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isRecording]);

  const togglePlayTake = (take: RecordedTake) => {
    if (playingTakeId === take.id) {
      audioPlayerRef.current?.pause();
      setPlayingTakeId(null);
      return;
    }
    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
    }
    const audio = new Audio(take.url);
    audioPlayerRef.current = audio;
    audio.onended = () => setPlayingTakeId(null);
    void audio.play();
    setPlayingTakeId(take.id);
  };

  const deleteTake = (id: string) => {
    onDeleteTake(id);
    if (playingTakeId === id) {
      audioPlayerRef.current?.pause();
      setPlayingTakeId(null);
    }
    requestAnimationFrame(() => {
      recordBtnRef.current?.focus();
    });
  };

  const displayedSteps = useMemo(() => {
    if (autoFill3Plus1 && (isPlaying || isSongMixActive) && playingTierDisplay === "fill") {
      return preset.tiers.fill.steps;
    }
    return editableSteps;
  }, [autoFill3Plus1, editableSteps, isPlaying, isSongMixActive, playingTierDisplay, preset]);

  const grooveSelectOptions = useMemo(
    () =>
      GROOVE_PRESETS.map((g) => ({
        value: g.id,
        label: g.name,
        hint: `${g.timeSignature} · Gợi ý ${g.bpmRange[0]}–${g.bpmRange[1]} BPM`,
      })),
    []
  );

  // Chia hàng lưới bước trên mobile (< md) để mỗi nút luôn đạt >= 34x40px
  const stepChunks = useMemo(() => {
    const total = displayedSteps.length;
    if (total === 16) {
      return [
        { label: "Phách 1 – 2", start: 0, end: 8 },
        { label: "Phách 3 – 4", start: 8, end: 16 },
      ];
    }
    if (preset.timeSignature === "3/4") {
      return [
        { label: "Phách 1", start: 0, end: 4 },
        { label: "Phách 2", start: 4, end: 8 },
        { label: "Phách 3", start: 8, end: 12 },
      ];
    }
    return [
      { label: "Nhịp 1 – 3", start: 0, end: 6 },
      { label: "Nhịp 4 – 6", start: 6, end: 12 },
    ];
  }, [displayedSteps.length, preset.timeSignature]);

  const renderDesktopGrid = () => {
    const colCount = displayedSteps.length;
    const gridTemplateClass =
      colCount === 16
        ? "grid-cols-[84px_repeat(16,minmax(0,1fr))] xl:grid-cols-[104px_repeat(16,minmax(0,1fr))]"
        : "grid-cols-[84px_repeat(12,minmax(0,1fr))] xl:grid-cols-[104px_repeat(12,minmax(0,1fr))]";
    return (
      <div className="hidden md:block">
        {/* Dải tiêu đề bước */}
        <div className={cn("grid items-center gap-1 pb-2 xl:gap-1.5", gridTemplateClass)}>
          <span className="px-1.5 text-xs font-medium text-muted xl:px-2">Phách</span>
          {displayedSteps.map((_, idx) => {
            const isBeatStart =
              preset.timeSignature === "6/8" ? idx % 2 === 0 : idx % 4 === 0;
            const isCurrent = currentStep === idx;
            return (
              <div
                key={`hdr-${idx}`}
                className={cn(
                  "flex h-7 items-center justify-center rounded-lg text-xs tabular-nums transition-colors",
                  isCurrent
                    ? "bg-primary font-semibold text-primary-foreground"
                    : isBeatStart
                      ? "bg-background font-semibold text-foreground"
                      : "text-muted"
                )}
              >
                {getStepLabel(idx, preset.timeSignature)}
              </div>
            );
          })}
        </div>

        {/* 3 hàng âm thanh chính: Bass, Snare, Ghost */}
        {(
          [
            {
              key: "bass",
              label: notationMode === "coro" ? "Bass (B)" : "Bùm",
              sub: "1/3 trên–giữa",
              onAudition: () => cajonAudio.triggerBass(undefined, 1, cajonVolume / 100),
            },
            {
              key: "snare",
              label: notationMode === "coro" ? "Snare (S)" : "Chát",
              sub: "Mép trên",
              onAudition: () => cajonAudio.triggerSnare(undefined, 1, cajonVolume / 100),
            },
            {
              key: "ghost",
              label: notationMode === "coro" ? "Ghost (g)" : "tíc (lót)",
              sub: "Góc trên (HH)",
              onAudition: () => cajonAudio.triggerGhost(undefined, cajonVolume / 100),
            },
          ] as const
        ).map((row) => (
          <div
            key={row.key}
            className={cn("grid items-center gap-1 py-1 xl:gap-1.5", gridTemplateClass)}
          >
            <button
              type="button"
              onClick={row.onAudition}
              title="Bấm để nghe thử âm này"
              className="flex min-h-10 cursor-pointer flex-col items-start justify-center rounded-xl px-1.5 text-left outline-hidden transition-colors hover:bg-item-hover xl:px-2"
            >
              <span className="text-xs font-semibold text-foreground">{row.label}</span>
              <span className="truncate text-xs text-muted">{row.sub}</span>
            </button>

            {displayedSteps.map((cell, idx) => {
              const isCurrent = currentStep === idx;
              const val = cell[row.key];
              const isGroupDivider =
                preset.timeSignature === "6/8" ? idx === 6 : idx > 0 && idx % 4 === 0;
              const tokenText =
                row.key === "bass"
                  ? notationMode === "coro"
                    ? "B"
                    : "Bùm"
                  : row.key === "snare"
                    ? notationMode === "coro"
                      ? "S"
                      : "Chát"
                    : notationMode === "coro"
                      ? "g"
                      : "tíc";

              return (
                <button
                  key={`${row.key}-${idx}`}
                  type="button"
                  onClick={() => toggleGridCell(idx, row.key)}
                  aria-label={`${row.label} bước ${idx + 1}`}
                  aria-pressed={val > 0}
                  className={cn(
                    "relative flex h-11 cursor-pointer items-center justify-center rounded-xl text-xs font-semibold outline-hidden transition-colors",
                    isGroupDivider && "ring-1 ring-inset ring-black/5",
                    val > 0 && row.key === "bass" && "bg-primary text-primary-foreground hover:bg-primary-hover",
                    val > 0 && row.key === "snare" && "bg-foreground text-surface hover:opacity-90",
                    val > 0 && row.key === "ghost" && "border border-border-strong bg-secondary text-foreground hover:bg-secondary-hover",
                    val === 0 &&
                      (isCurrent
                        ? "border border-primary/40 bg-primary-light text-primary"
                        : "border border-border-strong bg-surface text-muted hover:bg-item-hover"),
                    isCurrent && val > 0 && "ring-2 ring-focus"
                  )}
                >
                  {val > 0 ? tokenText : ""}
                  {val === 2 ? (
                    <span
                      className="absolute top-1 right-1 size-1.5 rounded-full bg-current opacity-85"
                      aria-hidden="true"
                    />
                  ) : null}
                </button>
              );
            })}
          </div>
        ))}

        {/* Hàng tay Phải / Trái (R / L) */}
        {showSticking ? (
          <div className={cn("grid items-center gap-1 pt-1.5 xl:gap-1.5", gridTemplateClass)}>
            <span className="px-1.5 text-xs text-muted xl:px-2">Tay R / L</span>
            {displayedSteps.map((cell, idx) => {
              const hasHit = cell.bass > 0 || cell.snare > 0 || cell.ghost > 0;
              const isCurrent = currentStep === idx;
              return (
                <div
                  key={`hand-${idx}`}
                  className={cn(
                    "flex h-6 items-center justify-center rounded-lg text-xs font-medium",
                    hasHit
                      ? isCurrent
                        ? "font-semibold text-primary"
                        : "text-foreground/80"
                      : "text-muted"
                  )}
                >
                  {hasHit ? (
                    cell.hand || (idx % 2 === 0 ? "R" : "L")
                  ) : (
                    <span className="size-1 rounded-full bg-border-strong" aria-hidden="true" />
                  )}
                </div>
              );
            })}
          </div>
        ) : null}
      </div>
    );
  };

  const renderMobileGrid = () => {
    return (
      <div className="space-y-4 md:hidden">
        {stepChunks.map((chunk) => {
          const chunkCols = chunk.end - chunk.start;
          const slice = displayedSteps.slice(chunk.start, chunk.end);
          return (
            <div key={chunk.label} className="space-y-2 rounded-xl bg-background px-2.5 py-3">
              <div className="flex items-center justify-between px-0.5">
                <span className="text-xs font-medium text-foreground">{chunk.label}</span>
                <span className="text-xs text-muted">Chạm ô để bật/tắt</span>
              </div>

              {/* Hàng số phách */}
              <div
                className="grid gap-1"
                style={{ gridTemplateColumns: `repeat(${chunkCols}, minmax(0, 1fr))` }}
              >
                {slice.map((_, offset) => {
                  const idx = chunk.start + offset;
                  const isCurrent = currentStep === idx;
                  return (
                    <div
                      key={`mhdr-${idx}`}
                      className={cn(
                        "flex h-6 items-center justify-center rounded-lg text-xs tabular-nums",
                        isCurrent
                          ? "bg-primary font-semibold text-primary-foreground"
                          : "font-medium text-muted"
                      )}
                    >
                      {getStepLabel(idx, preset.timeSignature)}
                    </div>
                  );
                })}
              </div>

              {/* Các hàng trống có nhãn hàng rõ ràng */}
              {(
                [
                  {
                    key: "bass",
                    short: notationMode === "coro" ? "B" : "Bùm",
                    rowTitle: notationMode === "coro" ? "Bass (B)" : "Bùm",
                    hint: "1/3 trên–giữa",
                    label: "Bass",
                  },
                  {
                    key: "snare",
                    short: notationMode === "coro" ? "S" : "Chát",
                    rowTitle: notationMode === "coro" ? "Snare (S)" : "Chát",
                    hint: "Mép trên",
                    label: "Snare",
                  },
                  {
                    key: "ghost",
                    short: notationMode === "coro" ? "g" : "tíc",
                    rowTitle: notationMode === "coro" ? "Ghost (g)" : "tíc (lót)",
                    hint: "Góc trên (HH)",
                    label: "Ghost",
                  },
                ] as const
              ).map((row) => (
                <div key={`mrow-${chunk.label}-${row.key}`} className="space-y-1">
                  <div className="flex items-center justify-between px-0.5 text-xs">
                    <span className="font-medium text-foreground">{row.rowTitle}</span>
                    <span className="text-muted">{row.hint}</span>
                  </div>
                  <div
                    className="grid gap-1"
                    style={{ gridTemplateColumns: `repeat(${chunkCols}, minmax(0, 1fr))` }}
                  >
                    {slice.map((cell, offset) => {
                      const idx = chunk.start + offset;
                      const val = cell[row.key];
                      const isCurrent = currentStep === idx;
                      return (
                        <button
                          key={`mcell-${row.key}-${idx}`}
                          type="button"
                          onClick={() => toggleGridCell(idx, row.key)}
                          aria-label={`${row.label} bước ${idx + 1}`}
                          aria-pressed={val > 0}
                          className={cn(
                            "relative flex h-10 cursor-pointer items-center justify-center rounded-lg text-xs font-semibold outline-hidden transition-colors",
                            val > 0 && row.key === "bass" && "bg-primary text-primary-foreground",
                            val > 0 && row.key === "snare" && "bg-foreground text-surface",
                            val > 0 &&
                              row.key === "ghost" &&
                              "border border-border-strong bg-secondary text-foreground",
                            val === 0 &&
                              (isCurrent
                                ? "border border-primary/50 bg-primary-light text-primary"
                                : "border border-border-strong bg-surface text-muted"),
                            isCurrent && val > 0 && "ring-2 ring-focus"
                          )}
                        >
                          {val > 0 ? row.short : ""}
                          {val === 2 ? (
                            <span
                              className="absolute top-1 right-1 size-1.5 rounded-full bg-current opacity-85"
                              aria-hidden="true"
                            />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}

              {/* Hàng tay Phải / Trái (R / L) trên mobile */}
              {showSticking ? (
                <div className="space-y-1 pt-0.5">
                  <div className="px-0.5 text-xs text-muted">Tay R / L</div>
                  <div
                    className="grid gap-1"
                    style={{ gridTemplateColumns: `repeat(${chunkCols}, minmax(0, 1fr))` }}
                  >
                    {slice.map((cell, offset) => {
                      const idx = chunk.start + offset;
                      const hasHit = cell.bass > 0 || cell.snare > 0 || cell.ghost > 0;
                      const isCurrent = currentStep === idx;
                      return (
                        <div
                          key={`mhand-${idx}`}
                          className={cn(
                            "flex h-6 items-center justify-center rounded-lg text-xs font-medium",
                            hasHit
                              ? isCurrent
                                ? "font-semibold text-primary"
                                : "text-foreground/80"
                              : "text-muted"
                          )}
                        >
                          {hasHit ? (
                            cell.hand || (idx % 2 === 0 ? "R" : "L")
                          ) : (
                            <span className="size-1 rounded-full bg-border-strong" aria-hidden="true" />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    );
  };

  const formattedSessionTime = `${String(Math.floor(activeSeconds / 60)).padStart(2, "0")}:${String(
    activeSeconds % 60
  ).padStart(2, "0")}`;

  return (
    <div className="space-y-4">
      {/* Trình phát nhạc nền tích hợp khi đang tập theo 1 bài hát cụ thể */}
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
          onStopStandaloneMetronome={stopPlayback}
          onStartGuitarWithMetronome={handleStartGuitarWithMetronome}
          onSyncBridgeChange={setSongSyncBridge}
          onDismissSong={onDismissSong}
          onOpenVirtualCajon={onOpenVirtualCajon}
          onNotify={onNotify}
        />
      ) : null}

      {/* Khối 1: Bộ điều khiển Phát, BPM, Tap Tempo & Chọn Điệu */}
      <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          {/* Chọn điệu & Thời lượng */}
          <div className="grid min-w-0 flex-1 grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
            <SelectField
              label="Điệu đang ôn"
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

            <div className="flex items-end gap-2">
              <div>
                <span className="mb-1.5 block text-sm font-medium text-foreground">Nhịp · Vùng</span>
                <div className="flex h-11 items-center gap-2 rounded-xl border border-border-strong bg-background px-3.5 text-sm font-medium tabular-nums text-foreground md:h-10">
                  <span>{preset.timeSignature}</span>
                  <span className="text-muted">·</span>
                  <span>
                    {preset.bpmRange[0]}–{preset.bpmRange[1]}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Cụm nút Transport & BPM */}
          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:gap-3">
            <Button
              variant="primary"
              icon={isPlaying ? Square : Play}
              onClick={handleTogglePlay}
              className="min-h-11 sm:min-h-10 sm:min-w-28"
            >
              {isPlaying ? "Dừng" : "Phát nhịp"}
            </Button>

            <Button
              variant="outline"
              onClick={handleTapTempo}
              className={cn("min-h-11 sm:min-h-10", tapFeedback && "bg-button-hover")}
            >
              Tap nhịp
            </Button>

            <div className="col-span-2 flex h-11 items-center justify-between rounded-xl border border-border-strong bg-surface p-1 sm:col-span-1 sm:h-10 sm:justify-center">
              <button
                type="button"
                aria-label="Giảm 1 BPM"
                onClick={() => onChangeBpm(Math.max(40, bpm - 1))}
                className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-foreground/75 outline-hidden transition-colors hover:bg-foreground/5 hover:text-foreground sm:size-8"
              >
                <Minus className="size-4" aria-hidden="true" />
              </button>
              <div className="flex min-w-20 items-baseline justify-center gap-1 px-2 tabular-nums">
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

        {/* Thanh trượt BPM + Trạng thái phát trực tiếp */}
        <div className="mt-4 flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <label htmlFor="bpm-range" className="w-fit shrink-0 cursor-pointer text-xs font-medium text-muted">
              Tốc độ
            </label>
            <RangeSlider
              id="bpm-range"
              ariaLabel="Điều chỉnh tốc độ BPM"
              min={40}
              max={180}
              value={bpm}
              onChange={onChangeBpm}
              className="max-w-sm"
            />
            <span className="shrink-0 text-xs tabular-nums text-muted">40–180</span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
            {countInBeatDisplay > 0 ? (
              <span className="rounded-full bg-amber-50 px-2.5 py-1 font-medium text-amber-700 ring-1 ring-inset ring-black/5">
                Đếm vào: {countInBeatDisplay}
              </span>
            ) : isSongMixActive ? (
              <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-medium text-emerald-700 ring-1 ring-inset ring-black/5">
                Ô nhịp {currentBarDisplay} · Đang ghép theo nhạc ({Math.round(bpm * songSyncBridge.playbackRate)} BPM)
              </span>
            ) : isPlaying ? (
              <span
                className={cn(
                  "rounded-full px-2.5 py-1 font-medium ring-1 ring-inset ring-black/5",
                  isInGapBar
                    ? "bg-amber-50 text-amber-700"
                    : "bg-emerald-50 text-emerald-700"
                )}
              >
                {isInGapBar
                  ? `Ô ${currentBarDisplay} · Im lặng (tự giữ nhịp)`
                  : autoFill3Plus1 && playingTierDisplay === "fill"
                    ? `Ô ${currentBarDisplay} · Đang chạy Câu báo`
                    : `Ô nhịp ${currentBarDisplay}`}
              </span>
            ) : (
              <span className="text-muted">Sẵn sàng · Phím Space để phát</span>
            )}
          </div>
        </div>
      </section>

      {/* Khối 2: Lưới nhịp tương tác 3 nấc + Ký hiệu Coro */}
      <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
        <header className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-foreground">
                {activeWarmupDrill ? `Bài khởi động: ${activeWarmupDrill.name}` : "Lưới tiết tấu tương tác"}
              </h2>
              {activeWarmupDrill ? (
                <span className="rounded-full bg-primary-light px-2.5 py-0.5 text-xs font-medium text-primary">
                  Khởi động cổ tay
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-sm text-pretty text-muted">
              {activeWarmupDrill ? activeWarmupDrill.goal : preset.tiers[activeTier].description}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl<GrooveTierKey>
              ariaLabel="Chọn nấc luyện tập"
              value={activeTier}
              onChange={(tier) => {
                if (tier === "fill") setAutoFill3Plus1(false);
                onChangeTier(tier);
              }}
              options={[
                { value: "basic", label: "Mẫu gốc" },
                { value: "variation", label: "Biến thể" },
                { value: "fill", label: "Câu báo" },
              ]}
            />
          </div>
        </header>

        {/* Thanh tùy chọn hiển thị & 3+1 Fill */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-background px-3 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl<NotationMode>
              ariaLabel="Kiểu chữ trên ô nhịp"
              value={notationMode}
              onChange={onChangeNotationMode}
              options={[
                { value: "coro", label: "Ký hiệu B · S · g" },
                { value: "vocal", label: "Âm Bùm · Chát" },
              ]}
            />

            <button
              type="button"
              aria-pressed={showSticking}
              onClick={() => setShowSticking((prev) => !prev)}
              className={cn(
                "inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-xs font-medium outline-hidden transition-colors",
                showSticking
                  ? "bg-primary text-primary-foreground"
                  : "bg-foreground/5 text-foreground/75 hover:bg-foreground/10 hover:text-foreground"
              )}
            >
              {showSticking ? <Check className="size-3.5" aria-hidden="true" /> : null}
              Hiện tay R/L
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-pressed={autoFill3Plus1}
              onClick={() => {
                setAutoFill3Plus1((prev) => {
                  const next = !prev;
                  if (next && activeTier === "fill") {
                    onChangeTier("variation");
                  }
                  return next;
                });
              }}
              className={cn(
                "inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-xs font-medium outline-hidden transition-colors",
                autoFill3Plus1
                  ? "bg-primary text-primary-foreground"
                  : "bg-foreground/5 text-foreground/75 hover:bg-foreground/10 hover:text-foreground"
              )}
            >
              {autoFill3Plus1 ? <Check className="size-3.5" aria-hidden="true" /> : null}
              Tự ghép 3 ô + 1 Câu báo
            </button>

            {hasAnyStepHit ? (
              <Button
                variant="outline"
                icon={Eraser}
                onClick={clearPattern}
                className="min-h-10 rounded-xl px-3.5 py-1.5 text-xs"
              >
                Xoá lưới
              </Button>
            ) : null}

            {isCustomPattern ? (
              <Button
                variant="outline"
                icon={RotateCcw}
                onClick={resetPatternToPreset}
                className="min-h-10 rounded-xl px-3.5 py-1.5 text-xs"
              >
                Khôi phục mẫu
              </Button>
            ) : null}
          </div>
        </div>

        {/* Lưới nhịp Desktop & Mobile */}
        {renderDesktopGrid()}
        {renderMobileGrid()}

        {/* Dòng nhắc ký hiệu nhanh & mẹo kỹ thuật Coro */}
        <div className="mt-4 flex flex-col gap-1.5 border-t border-border pt-3 text-xs text-muted">
          <p className="font-mono text-foreground/80">
            {isCustomPattern
              ? formatStepsNotation(displayedSteps, notationMode)
              : notationMode === "coro"
                ? preset.tiers[
                    autoFill3Plus1 && (isPlaying || isSongMixActive) && playingTierDisplay === "fill"
                      ? "fill"
                      : activeTier
                  ].coroText
                : preset.tiers[
                    autoFill3Plus1 && (isPlaying || isSongMixActive) && playingTierDisplay === "fill"
                      ? "fill"
                      : activeTier
                  ].vocalText}
          </p>
          <p className="text-pretty">
            {activeWarmupDrill ? activeWarmupDrill.stickingHint : preset.coroTip}
          </p>
        </div>
      </section>

      {/* Khối 3: Bố cục 2x2 cân xứng — Bộ trộn âm thanh · Bài tập đi Band · Ghi âm · Khởi động Cổ tay & Phiên tập */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Ô 1 (Trái trên): Bộ trộn âm thanh & Mặt trống nhanh */}
        <section className="flex flex-col rounded-2xl border border-border bg-surface p-4 sm:p-5">
          <header className="mb-3 flex items-center justify-between gap-2">
            <h2 className="min-w-0 text-base font-semibold text-balance text-foreground">
              Bộ trộn âm thanh
            </h2>
            <Button
              variant="outline"
              icon={HandIcon}
              onClick={() => setShowPadPanel((prev) => !prev)}
              aria-expanded={showPadPanel}
              className="min-h-9 h-9 shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs"
            >
              {showPadPanel ? "Ẩn mặt trống" : "Mở mặt trống"}
            </Button>
          </header>

          <div className="divide-y divide-border">
            {/* Tiếng Cajon mẫu */}
            <div className="flex flex-col gap-2 py-3 first:pt-0">
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p id="lbl-cajon-mute" className="text-sm font-medium text-foreground">
                    Tiếng Cajon mẫu
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    Tắt đi để tự đánh theo Click, kiểm tra độ đều hai tay.
                  </p>
                </div>
                <SwitchControl
                  checked={cajonEnabled}
                  onChange={setCajonEnabled}
                  labelledBy="lbl-cajon-mute"
                />
              </div>
              {cajonEnabled ? (
                <div className="flex items-center gap-2 pt-1">
                  <Volume2 className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
                  <RangeSlider
                    ariaLabel="Âm lượng trống Cajon"
                    min={15}
                    max={100}
                    value={cajonVolume}
                    onChange={setCajonVolume}
                    className="max-w-xs"
                  />
                  <span className="w-8 text-right text-xs tabular-nums text-muted">
                    {cajonVolume}%
                  </span>
                </div>
              ) : null}
            </div>

            {/* Tiếng Click đếm nhịp */}
            <div className="flex flex-col gap-2 py-3">
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p id="lbl-click-mute" className="text-sm font-medium text-pretty text-foreground">
                    Click đếm nhịp
                  </p>
                  <p className="mt-0.5 text-xs text-pretty text-muted">
                    Giữ chắc phách 1 và kiểm soát tốc độ hai tay.
                  </p>
                </div>
                <SwitchControl
                  checked={clickEnabled}
                  onChange={setClickEnabled}
                  labelledBy="lbl-click-mute"
                />
              </div>
              {clickEnabled ? (
                <div className="flex items-center gap-2 pt-1">
                  <Volume2 className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
                  <RangeSlider
                    ariaLabel="Âm lượng Click"
                    min={15}
                    max={100}
                    value={clickVolume}
                    onChange={setClickVolume}
                    className="max-w-xs"
                  />
                  <span className="w-8 text-right text-xs tabular-nums text-muted">
                    {clickVolume}%
                  </span>
                </div>
              ) : null}
            </div>

            {/* Tiếng Hi-Hat Cymbal đi band */}
            <div className="flex items-center justify-between gap-4 py-3">
              <div className="min-w-0">
                <p id="lbl-hihat-groove" className="text-sm font-medium text-pretty text-foreground">
                  Hi-Hat Cymbal đi band
                </p>
                <p className="mt-0.5 text-xs text-pretty text-muted">
                  Bật thêm lá Hi-Hat kim loại giữ phách cùng Kick và Snare (tắt để nghe thuần Cajon mộc).
                </p>
              </div>
              <SwitchControl
                checked={hiHatEnabled}
                onChange={setHiHatEnabled}
                labelledBy="lbl-hihat-groove"
              />
            </div>

            {/* Đệm Guitar mẫu */}
            <div className="flex items-center justify-between gap-4 pt-3">
              <div className="min-w-0">
                <p id="lbl-guitar" className="text-sm font-medium text-pretty text-foreground">
                  Nhạc đệm Guitar Acoustic mẫu
                </p>
                <p className="mt-0.5 text-xs text-pretty text-muted">
                  Vòng hợp âm {guitarProgression.displayKey} ({guitarProgression.chordNames.join(" – ")}) khớp điệu để tập ăn ý với ban nhạc.
                </p>
              </div>
              <SwitchControl
                checked={guitarEnabled}
                onChange={setGuitarEnabled}
                labelledBy="lbl-guitar"
              />
            </div>
          </div>

          {/* Mặt trống gõ thử nhanh */}
          <div
            inert={!showPadPanel}
            className={cn(
              "grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none",
              showPadPanel ? "mt-4 grid-rows-[1fr]" : "grid-rows-[0fr]"
            )}
          >
            <div className="min-h-0 overflow-hidden">
              <div className="grid grid-cols-2 gap-2 border-t border-border pt-4">
                <button
                  type="button"
                  onPointerDown={(e) => {
                    if (e.pointerType === "mouse" && e.button !== 0) return;
                    cajonAudio.triggerZone("snare-l", 1, cajonVolume / 100);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      cajonAudio.triggerZone("snare-l", 1, cajonVolume / 100);
                    }
                  }}
                  className="flex min-h-14 cursor-pointer flex-col items-start justify-between rounded-xl border border-border-strong bg-background p-3 text-left outline-hidden transition-colors touch-none select-none hover:bg-secondary active:bg-foreground active:text-surface"
                >
                  <span className="text-xs font-semibold">Snare Trái (S)</span>
                  <span className="text-xs text-pretty text-muted">Phím D · Mép trên</span>
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => {
                    if (e.pointerType === "mouse" && e.button !== 0) return;
                    cajonAudio.triggerZone("snare-r", 1, cajonVolume / 100);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      cajonAudio.triggerZone("snare-r", 1, cajonVolume / 100);
                    }
                  }}
                  className="flex min-h-14 cursor-pointer flex-col items-start justify-between rounded-xl border border-border-strong bg-background p-3 text-left outline-hidden transition-colors touch-none select-none hover:bg-secondary active:bg-foreground active:text-surface"
                >
                  <span className="text-xs font-semibold">Snare Phải (S)</span>
                  <span className="text-xs text-pretty text-muted">Phím K · Mép trên</span>
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => {
                    if (e.pointerType === "mouse" && e.button !== 0) return;
                    cajonAudio.triggerZone("ghost-l", 1, cajonVolume / 100);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      cajonAudio.triggerZone("ghost-l", 1, cajonVolume / 100);
                    }
                  }}
                  className="flex min-h-14 cursor-pointer flex-col items-start justify-between rounded-xl border border-border-strong bg-background p-3 text-left outline-hidden transition-colors touch-none select-none hover:bg-secondary active:bg-secondary-hover"
                >
                  <span className="text-xs font-semibold">Hi-Hat / Ghost (g)</span>
                  <span className="text-xs text-pretty text-muted">Phím S / L · Góc trên</span>
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => {
                    if (e.pointerType === "mouse" && e.button !== 0) return;
                    cajonAudio.triggerZone("bass", 1, cajonVolume / 100);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      cajonAudio.triggerZone("bass", 1, cajonVolume / 100);
                    }
                  }}
                  className="flex min-h-14 cursor-pointer flex-col items-start justify-between rounded-xl bg-primary-light p-3 text-left text-primary outline-hidden transition-colors touch-none select-none hover:bg-primary hover:text-primary-foreground"
                >
                  <span className="text-xs font-semibold">Kick / Bass (B)</span>
                  <span className="text-xs text-pretty">Phím F / J · 1/3 trên–giữa</span>
                </button>
              </div>
              {onOpenVirtualCajon ? (
                <div className="mt-2.5 flex justify-end">
                  <button
                    type="button"
                    onClick={onOpenVirtualCajon}
                    className="inline-flex h-8 cursor-pointer items-center text-xs font-medium text-foreground/70 underline-offset-4 outline-hidden transition-colors hover:text-foreground hover:underline"
                  >
                    Mở Trống Cajon ảo đầy đủ (chỉnh dây Snare &amp; chấm nhịp)
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </section>

        {/* Ô 2 (Phải trên): Bài tập Cứng tay & Đi Band + Khởi động Cổ tay Coro */}
        <section className="flex flex-col rounded-2xl border border-border bg-surface p-4 sm:p-5">
          <header className="mb-3">
            <h2 className="text-base font-semibold text-balance text-foreground">
              Bài tập Cứng tay &amp; Đi Band
            </h2>
            <p className="mt-0.5 text-xs text-pretty text-muted">
              Rèn đồng hồ nhịp ngầm, sức bền cổ tay và khởi động 3 phút trước khi ghép bài hát.
            </p>
          </header>

          <div className="divide-y divide-border">
            {/* Đếm trước 1 ô nhịp (Count-in) */}
            <div className="flex items-center justify-between gap-4 py-3 first:pt-0">
              <div className="min-w-0">
                <p id="lbl-count-in" className="text-sm font-medium text-pretty text-foreground">
                  Đếm trước 1 ô nhịp (Count-in)
                </p>
                <p className="mt-0.5 text-xs text-pretty text-muted">
                  Nghe {getCountInCount(preset.timeSignature)} tiếng đếm đầu để chuẩn bị tay trước khi vào nhịp chính.
                </p>
              </div>
              <SwitchControl
                checked={countInEnabled}
                onChange={setCountInEnabled}
                labelledBy="lbl-count-in"
              />
            </div>

            {/* Gap Click */}
            <div className="flex flex-col gap-2.5 py-3">
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p id="lbl-gap-click" className="text-sm font-medium text-pretty text-foreground">
                    Gap Click (Luyện đồng hồ nhịp ngầm)
                  </p>
                  <p className="mt-0.5 text-xs text-pretty text-muted">
                    Tắt tiếng đệm ở ô cuối để tự giữ nhịp và kiểm tra độ khớp khi vào lại phách 1.
                  </p>
                </div>
                <SwitchControl
                  checked={gapClickEnabled}
                  onChange={setGapClickEnabled}
                  labelledBy="lbl-gap-click"
                />
              </div>
              {gapClickEnabled ? (
                <div className="flex flex-wrap items-center gap-2">
                  <SegmentedControl<"3-1" | "2-2">
                    ariaLabel="Chu kỳ tắt Click"
                    value={gapMode}
                    onChange={setGapMode}
                    options={[
                      { value: "3-1", label: "3 ô có · 1 ô tắt" },
                      { value: "2-2", label: "2 ô có · 2 ô tắt" },
                    ]}
                  />
                </div>
              ) : null}
            </div>

            {/* Tăng tốc tự động */}
            <div className="flex flex-col gap-2.5 py-3">
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p id="lbl-speed-trainer" className="text-sm font-medium text-foreground">
                    Tăng BPM tự động (Speed Trainer)
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    Tăng nhẹ tốc độ sau mỗi 4 ô nhịp để cổ tay dẻo và bền sức hơn.
                  </p>
                </div>
                <SwitchControl
                  checked={speedTrainerEnabled}
                  onChange={setSpeedTrainerEnabled}
                  labelledBy="lbl-speed-trainer"
                />
              </div>
              {speedTrainerEnabled ? (
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <div className="flex items-center gap-2 text-muted">
                    <span>Mỗi 4 ô tăng</span>
                    <SegmentedControl<"2" | "3" | "5">
                      ariaLabel="Bước tăng BPM tự động"
                      value={String(speedStepBpm) as "2" | "3" | "5"}
                      onChange={(v) => setSpeedStepBpm(Number(v))}
                      options={[
                        { value: "2", label: "+2" },
                        { value: "3", label: "+3" },
                        { value: "5", label: "+5" },
                      ]}
                    />
                  </div>
                  <label className="flex w-fit cursor-pointer items-center gap-1.5 text-muted">
                    Đích
                    <input
                      type="number"
                      min={bpm}
                      max={180}
                      value={speedTargetInput}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setSpeedTargetInput(raw);
                        const parsed = Number.parseInt(raw, 10);
                        if (Number.isFinite(parsed) && parsed >= bpm && parsed <= 180) {
                          setSpeedTargetBpm(parsed);
                        }
                      }}
                      onBlur={() => {
                        const parsed = Number.parseInt(speedTargetInput, 10);
                        const clamped = Number.isFinite(parsed)
                          ? Math.max(bpm, Math.min(180, parsed))
                          : Math.max(bpm, speedTargetBpm);
                        setSpeedTargetBpm(clamped);
                        setSpeedTargetInput(String(clamped));
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          const parsed = Number.parseInt(speedTargetInput, 10);
                          const clamped = Number.isFinite(parsed)
                            ? Math.max(bpm, Math.min(180, parsed))
                            : Math.max(bpm, speedTargetBpm);
                          setSpeedTargetBpm(clamped);
                          setSpeedTargetInput(String(clamped));
                        }
                      }}
                      className="h-9 w-16 rounded-lg border border-border-strong bg-surface px-2 text-base font-medium tabular-nums text-foreground outline-hidden focus:border-focus focus:ring-2 focus:ring-focus md:text-xs"
                    />
                    BPM
                  </label>
                </div>
              ) : null}
            </div>

            {/* Khởi động cổ tay Coro 3 phút (nạp thẳng lên lưới 16 bước) */}
            <div className="pt-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium text-pretty text-foreground">
                  Khởi động cổ tay &amp; Chia phách Coro
                </p>
                <span className="shrink-0 whitespace-nowrap text-xs text-muted">Nạp thẳng lên lưới</span>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                {CORO_WARMUP_DRILLS.map((drill) => {
                  const isActive = activeWarmupId === drill.id && isCustomPattern;
                  return (
                    <button
                      key={drill.id}
                      type="button"
                      onClick={() => handleLoadWarmupDrill(drill)}
                      className={cn(
                        "flex min-h-9 cursor-pointer items-center justify-between gap-1.5 rounded-xl border px-3 py-1.5 text-left text-xs font-medium outline-hidden transition-colors",
                        isActive
                          ? "border-primary bg-primary-light text-primary"
                          : "border-border-strong bg-surface text-foreground hover:bg-button-hover"
                      )}
                    >
                      <span className="truncate">{drill.shortLabel}</span>
                      <span className="shrink-0 font-mono text-xs tabular-nums text-muted">
                        {drill.recommendedBpm}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Ô 3 (Trái dưới): Ghi âm tự nghe lại */}
        <section className="flex flex-col rounded-2xl border border-border bg-surface p-4 sm:p-5">
            <header className="mb-3 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-foreground">
                  Ghi âm tự nghe lại
                </h2>
                <p className="mt-1 text-sm text-pretty text-muted">
                  Thu nhanh 15–30 giây khi tự đánh theo Click (nên đeo tai nghe để thu rõ tiếng trống).
                </p>
              </div>
            </header>

            <div className="flex flex-wrap items-center gap-3">
              {!isRecording ? (
                <Button ref={recordBtnRef} variant="outline" icon={Mic} onClick={startRecording}>
                  Bắt đầu thu âm
                </Button>
              ) : (
                <Button variant="danger" icon={Square} onClick={stopRecording}>
                  Dừng thu ·{" "}
                  <span className="tabular-nums">
                    {String(Math.floor(recordSeconds / 60)).padStart(2, "0")}:
                    {String(recordSeconds % 60).padStart(2, "0")}
                  </span>
                </Button>
              )}

              {isRecording ? (
                <div className="flex flex-1 items-center gap-2">
                  <AudioLines className="size-4 shrink-0 text-rose-700" aria-hidden="true" />
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-background">
                    <div
                      className="h-full rounded-full bg-rose-600 transition-[width] duration-75"
                      style={{ width: `${micLevel}%` }}
                    />
                  </div>
                </div>
              ) : null}
            </div>

            {micError ? (
              <p className="mt-3 text-xs text-red-600">{micError}</p>
            ) : null}

            <div className="mt-4 border-t border-border pt-3">
              {takes.length === 0 ? (
                <p className="py-3 text-center text-sm text-muted">
                  Chưa có bản thu nào trong phiên này
                </p>
              ) : (
                <ul className="divide-y divide-border">
                  {takes.map((take) => {
                    const isPlayingThis = playingTakeId === take.id;
                    return (
                      <li
                        key={take.id}
                        className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <IconButton
                            label={isPlayingThis ? "Tạm dừng bản thu" : "Nghe lại bản thu"}
                            variant="secondary"
                            onClick={() => togglePlayTake(take)}
                            className="size-8 rounded-lg"
                          >
                            {isPlayingThis ? (
                              <Pause className="size-3.5" aria-hidden="true" />
                            ) : (
                              <Play className="size-3.5" aria-hidden="true" />
                            )}
                          </IconButton>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-foreground">
                              {take.title}
                            </p>
                            <p className="text-xs tabular-nums text-muted">
                              {take.durationSec} giây · {take.createdAt}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <a
                            href={take.url}
                            download={`cajon-${take.bpm}bpm-${take.id}.${
                              take.mimeType.includes("mp4")
                                ? "m4a"
                                : take.mimeType.includes("ogg")
                                  ? "ogg"
                                  : "webm"
                            }`}
                            aria-label="Tải bản thu xuống"
                            title="Tải bản thu xuống"
                            className="inline-flex size-8 items-center justify-center rounded-lg text-muted outline-hidden transition-colors hover:bg-foreground/5 hover:text-foreground"
                          >
                            <Download className="size-4" aria-hidden="true" />
                          </a>
                          <IconButton
                            label="Xoá bản thu"
                            onClick={() => deleteTake(take.id)}
                            className="size-8 rounded-lg hover:bg-rose-500/10 hover:text-rose-700"
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
                          </IconButton>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>

          {/* Ô 4 (Phải dưới): Bộ đếm thời gian phiên, Nhật ký & Phím tắt */}
          <section className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-background text-foreground">
                  <Timer className="size-5" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-xs font-medium text-muted">Thời gian tập phiên này</p>
                  <p className="text-lg font-semibold tabular-nums text-foreground">
                    {formattedSessionTime}
                  </p>
                </div>
              </div>

              <Button
                variant="outline"
                onClick={() => {
                  const minsToAdd = Math.max(1, Math.round(activeSeconds / 60));
                  onLogPracticeMinutes(minsToAdd, preset.shortName, bpm);
                  onResetSeconds();
                }}
              >
                Lưu {Math.max(1, Math.round(activeSeconds / 60))} phút vào nhật ký
              </Button>
            </div>

            <div className="mt-4 space-y-2 border-t border-border pt-3 text-xs text-muted">
              <p className="font-medium text-foreground">Gợi ý quy trình tự tập 15 phút chuẩn Coro:</p>
              <p className="text-pretty">
                3 phút khởi động cổ tay (Liên 1–2–4 / Single Stroke) · 7 phút ôn điệu chính + Câu báo 3+1 · 5 phút ghép nhạc bài hát hoặc thử Gap Click.
              </p>
              <p className="hidden pt-1 text-pretty lg:block">
                Phím tắt: Space (Phát/Dừng) · T (Tap nhịp) · M (Tắt trống mẫu) · G (Bật/tắt Gap Click) · Mũi tên Trái/Phải (±1 BPM)
              </p>
            </div>
          </section>
      </div>
    </div>
  );
}
