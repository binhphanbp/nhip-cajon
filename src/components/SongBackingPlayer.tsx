import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Disc3,
  Drum,
  ExternalLink,
  Guitar,
  Layers,
  Link2,
  Maximize2,
  Minimize2,
  Music,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  RotateCw,
  Search,
  Trash2,
  Upload,
  Volume2,
  X,
} from "lucide-react";
import { cajonAudio } from "../audio/cajonAudio";
import type { ChordFeel, StudioContextSong, TimeSignature } from "../types/cajon";
import { getGuitarProgression } from "../utils/chords";
import {
  formatBeatOffsetClock,
  getStepDurationInSongSec,
  readSmoothedMediaSec,
  updateSmoothedMediaAnchor,
  type MediaClockAnchor,
} from "../utils/songSync";
import { formatSecondsClock, parseVideoUrl } from "../utils/videoLessons";
import { Button, cn } from "./ui/Button";
import { RangeSlider } from "./ui/RangeSlider";
import { SegmentedControl } from "./ui/SegmentedControl";
import { StatusBadge } from "./ui/StatusBadge";
import { YouTubeLessonPlayer, type YouTubePlayerHandle } from "./YouTubeLessonPlayer";

export interface LocalBackingTrack {
  songId: string;
  fileName: string;
  url: string;
}

export interface SongSyncBridge {
  /** Chế độ phát đồng thời Nhạc bài + Tiếng trống mẫu */
  mixEnabled: boolean;
  /** Có kèm Click đếm nhịp khi đang ghép cùng nhạc bài không */
  mixClickEnabled: boolean;
  /** Nhạc YouTube / MP3 đang phát (kể cả khi tắt chế độ Ghép, dùng cho phím Space) */
  isMediaPlaying: boolean;
  /** Bộ đếm khóa pha nhạc + trống mẫu đang chạy thực sự */
  isBackingPlaying: boolean;
  /** Tốc độ phát nhạc nền (0.75 | 0.85 | 1 | 1.15) */
  playbackRate: number;
  /** Mốc phách 1 (giây trên timeline nhạc) */
  beatOffsetSec: number;
  /** Tăng mỗi khi người dùng bấm Khớp phách 1 / Nudge ±25ms / tua / lặp A-B */
  syncEpoch: number;
  /** Đọc mỏ neo thời gian nhạc đã lọc mượt theo AudioContext */
  getSmoothedAnchor: () => MediaClockAnchor | null;
  /** Bật / tạm dừng trình phát nhạc bài (dùng cho phím tắt Space khi đang ghép) */
  toggleBackingPlay: () => void;
}

type BackingSourceMode = "youtube" | "local" | "guitar";
type BackingSpeed = "0.75" | "0.85" | "1" | "1.15";

interface SongBackingPlayerProps {
  song: StudioContextSong;
  grooveFeel: ChordFeel;
  timeSignature: TimeSignature;
  stepsPerBar: number;
  currentBpm: number;
  isStandalonePlaying: boolean;
  guitarEnabled: boolean;
  localTrack: LocalBackingTrack | null;
  onSelectLocalTrack: (songId: string, file: File) => void;
  onClearLocalTrack: () => void;
  onUpdateSongUrl: (songId: string, nextUrl: string) => void;
  onUpdateSongBeatOffset: (songId: string, nextOffsetSec: number | undefined) => void;
  onUpdateSongBpm?: (songId: string, nextBpm: number) => void;
  mixWithGroove: boolean;
  onChangeMixWithGroove: (next: boolean) => void;
  mixClickEnabled: boolean;
  onChangeMixClickEnabled: (next: boolean) => void;
  onStopStandaloneMetronome: () => void;
  onStartGuitarWithMetronome: () => void;
  onSyncBridgeChange: (bridge: SongSyncBridge) => void;
  onDismissSong: () => void;
  onOpenVirtualCajon?: () => void;
  onOpenStudio?: () => void;
  onNotify?: (message: string, detail?: string, tone?: "success" | "info") => void;
}

export function SongBackingPlayer({
  song,
  grooveFeel,
  timeSignature,
  stepsPerBar,
  currentBpm,
  isStandalonePlaying,
  guitarEnabled,
  localTrack,
  onSelectLocalTrack,
  onClearLocalTrack,
  onUpdateSongUrl,
  onUpdateSongBeatOffset,
  onUpdateSongBpm,
  mixWithGroove,
  onChangeMixWithGroove,
  mixClickEnabled,
  onChangeMixClickEnabled,
  onStopStandaloneMetronome,
  onStartGuitarWithMetronome,
  onSyncBridgeChange,
  onDismissSong,
  onOpenVirtualCajon,
  onOpenStudio,
  onNotify,
}: SongBackingPlayerProps) {
  const parsedYoutube = useMemo(() => {
    if (!song.referenceUrl) return null;
    const res = parseVideoUrl(song.referenceUrl);
    if (res.ok && !("playlistOnly" in res) && res.source === "youtube") {
      return res;
    }
    return null;
  }, [song.referenceUrl]);

  const activeLocalTrack = localTrack && localTrack.songId === song.id ? localTrack : null;

  const [panelOpen, setPanelOpen] = useState(true);
  const [sourceMode, setSourceMode] = useState<BackingSourceMode>(() =>
    activeLocalTrack ? "local" : "youtube"
  );
  const [videoExpanded, setVideoExpanded] = useState(false);
  const [syncEpoch, setSyncEpoch] = useState(0);

  // Điều khiển chung cho trình phát YouTube & File MP3
  const ytRef = useRef<YouTubePlayerHandle>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mediaAnchorRef = useRef<MediaClockAnchor | null>(null);

  const [isBackingPlaying, setIsBackingPlaying] = useState(false);
  const [speed, setSpeed] = useState<BackingSpeed>("1");
  const [volume, setVolume] = useState(78);
  const [currentSec, setCurrentSec] = useState(0);
  const currentSecRef = useRef(0);
  currentSecRef.current = currentSec;
  const [durationSec, setDurationSec] = useState(0);
  const [loopA, setLoopA] = useState<number | null>(null);
  const [loopB, setLoopB] = useState<number | null>(null);
  const [loopEnabled, setLoopEnabled] = useState(false);

  // Chỉnh sửa link YouTube trực tiếp ngay trong khung tập
  const [editingUrl, setEditingUrl] = useState(false);
  const [urlDraft, setUrlDraft] = useState(song.referenceUrl);
  const [urlError, setUrlError] = useState("");

  const numericSpeed = Number(speed);
  const activeBeatOffsetSec = song.beatOffsetSec ?? 0;

  const bumpSyncEpoch = useCallback(() => {
    setSyncEpoch((n) => n + 1);
  }, []);

  // Đặt lại A-B loop & clock khi đổi bài hát
  useEffect(() => {
    setIsBackingPlaying(false);
    setCurrentSec(0);
    setDurationSec(0);
    setLoopA(null);
    setLoopB(null);
    setLoopEnabled(false);
    setEditingUrl(false);
    setUrlDraft(song.referenceUrl);
    setUrlError("");
    mediaAnchorRef.current = null;
    bumpSyncEpoch();
  }, [song.id, song.referenceUrl, bumpSyncEpoch]);

  // Đồng bộ tốc độ & âm lượng cho thẻ <audio> file máy
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = numericSpeed;
    if ("preservesPitch" in audio) {
      audio.preservesPitch = true;
    }
  }, [numericSpeed, activeLocalTrack?.url]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = Math.max(0, Math.min(1, volume / 100));
  }, [volume, activeLocalTrack?.url]);

  // Cập nhật mỏ neo đồng hồ khi tốc độ đổi
  useEffect(() => {
    if (isBackingPlaying && mediaAnchorRef.current) {
      const ctxTime = cajonAudio.getCurrentTime();
      const nowMedia = readSmoothedMediaSec(mediaAnchorRef.current, ctxTime);
      mediaAnchorRef.current = {
        mediaSec: nowMedia,
        audioCtxSec: ctxTime,
        playbackRate: numericSpeed,
      };
      bumpSyncEpoch();
    }
  }, [numericSpeed, isBackingPlaying, bumpSyncEpoch]);

  // Đẩy trạng thái khóa pha nhạc lên Phòng tập nhịp / Trống Coro ảo
  const getSmoothedAnchor = useCallback((): MediaClockAnchor | null => {
    if (sourceMode === "local" && audioRef.current && !audioRef.current.paused) {
      const ctxTime = cajonAudio.getCurrentTime();
      const res = updateSmoothedMediaAnchor(
        mediaAnchorRef.current,
        audioRef.current.currentTime,
        ctxTime,
        numericSpeed
      );
      mediaAnchorRef.current = res.anchor;
    }
    return mediaAnchorRef.current;
  }, [sourceMode, numericSpeed]);

  const toggleBackingPlayRef = useRef<() => void>(() => {});

  useEffect(() => {
    const activeMix = mixWithGroove && sourceMode !== "guitar";
    onSyncBridgeChange({
      mixEnabled: activeMix,
      mixClickEnabled,
      isMediaPlaying: sourceMode !== "guitar" && isBackingPlaying,
      isBackingPlaying: activeMix ? isBackingPlaying : false,
      playbackRate: numericSpeed,
      beatOffsetSec: activeBeatOffsetSec,
      syncEpoch,
      getSmoothedAnchor,
      toggleBackingPlay: () => toggleBackingPlayRef.current(),
    });
  }, [
    mixWithGroove,
    mixClickEnabled,
    sourceMode,
    isBackingPlaying,
    numericSpeed,
    activeBeatOffsetSec,
    syncEpoch,
    getSmoothedAnchor,
    onSyncBridgeChange,
  ]);

  // Tắt đồng bộ khi đóng/unmount
  useEffect(() => {
    return () => {
      onSyncBridgeChange({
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
    };
  }, [onSyncBridgeChange]);

  // Dừng trình phát kia khi chuyển nguồn phát
  const handleSwitchMode = (nextMode: BackingSourceMode) => {
    if (nextMode === sourceMode) return;
    if (sourceMode === "youtube") {
      ytRef.current?.pause();
    }
    if (sourceMode === "local" && audioRef.current) {
      audioRef.current.pause();
    }
    mediaAnchorRef.current = null;
    setIsBackingPlaying(false);
    setLoopA(null);
    setLoopB(null);
    setLoopEnabled(false);
    setCurrentSec(0);
    setDurationSec(0);
    setSourceMode(nextMode);
    bumpSyncEpoch();
  };

  // Tự dừng nhạc YouTube/MP3 khi người dùng bấm Phát nhịp độc lập để tránh hai nhịp đè nhau
  useEffect(() => {
    if (!isStandalonePlaying) return;
    if (sourceMode === "youtube") {
      ytRef.current?.pause();
    }
    if (sourceMode === "local" && audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
    }
  }, [isStandalonePlaying, sourceMode]);

  const handleYtPlayState = useCallback(
    (playing: boolean) => {
      setIsBackingPlaying(playing);
      if (playing) {
        onStopStandaloneMetronome();
        if (mixWithGroove) {
          cajonAudio.ensureContext();
        }
        const observed = ytRef.current?.getCurrentTime() ?? currentSecRef.current;
        const ctxTime = cajonAudio.getCurrentTime();
        mediaAnchorRef.current = {
          mediaSec: observed,
          audioCtxSec: ctxTime,
          playbackRate: numericSpeed,
        };
        bumpSyncEpoch();
      } else {
        mediaAnchorRef.current = null;
      }
    },
    [onStopStandaloneMetronome, mixWithGroove, numericSpeed, bumpSyncEpoch]
  );

  const handleYtTimeUpdate = useCallback(
    (curr: number, dur: number) => {
      setCurrentSec(curr);
      if (dur > 0) setDurationSec(dur);
      if (isBackingPlaying && sourceMode === "youtube") {
        const ctxTime = cajonAudio.getCurrentTime();
        const res = updateSmoothedMediaAnchor(mediaAnchorRef.current, curr, ctxTime, numericSpeed);
        mediaAnchorRef.current = res.anchor;
        if (res.jumped) {
          bumpSyncEpoch();
        }
      }
    },
    [isBackingPlaying, sourceMode, numericSpeed, bumpSyncEpoch]
  );

  const noopPersist = useCallback(() => {
    // Không ghi đè resume bài giảng
  }, []);

  const readCurrentLiveMediaSec = (): number => {
    if (sourceMode === "local" && audioRef.current) {
      return audioRef.current.currentTime;
    }
    if (isBackingPlaying && mediaAnchorRef.current) {
      return readSmoothedMediaSec(mediaAnchorRef.current, cajonAudio.getCurrentTime());
    }
    if (sourceMode === "youtube") {
      return ytRef.current?.getCurrentTime() ?? currentSec;
    }
    return currentSec;
  };

  const handleToggleMixWithGroove = () => {
    const next = !mixWithGroove;
    onChangeMixWithGroove(next);
    if (next) {
      onStopStandaloneMetronome();
      cajonAudio.ensureContext();
      // Dịu nhẹ âm lượng nhạc nền lần đầu bật ghép để tiếng Cajon mẫu nghe tách rõ
      setVolume((v) => (v > 70 ? 64 : v));
      if (isBackingPlaying) {
        const observed = readCurrentLiveMediaSec();
        mediaAnchorRef.current = {
          mediaSec: observed,
          audioCtxSec: cajonAudio.getCurrentTime(),
          playbackRate: numericSpeed,
        };
      }
      bumpSyncEpoch();
      onNotify?.(
        "Đã bật Ghép trống mẫu + Nhạc",
        "Bấm 'Khớp phách 1 (Bùm)' đúng lúc bài vào phách 1 để khóa nhịp khít.",
        "success"
      );
    }
  };

  const handleCaptureDownbeat = () => {
    cajonAudio.ensureContext();
    const nowMedia = readCurrentLiveMediaSec();
    const snapped = Math.max(0, Number(nowMedia.toFixed(3)));
    if (isBackingPlaying) {
      mediaAnchorRef.current = {
        mediaSec: snapped,
        audioCtxSec: cajonAudio.getCurrentTime(),
        playbackRate: numericSpeed,
      };
    }
    onUpdateSongBeatOffset(song.id, snapped);
    bumpSyncEpoch();
    onNotify?.(
      `Đã khóa Phách 1 tại ${formatBeatOffsetClock(snapped)}`,
      "Dùng -25ms / +25ms nếu muốn căn khít từng phần nhỏ.",
      "success"
    );
  };

  const handleNudgeOffset = (deltaSec: number) => {
    const barDuration = getStepDurationInSongSec(currentBpm, timeSignature) * stepsPerBar;
    let next = activeBeatOffsetSec + deltaSec;
    if (next < 0) {
      next = ((next % barDuration) + barDuration) % barDuration;
    }
    onUpdateSongBeatOffset(song.id, Number(next.toFixed(3)));
    bumpSyncEpoch();
  };

  const seekBy = (deltaSec: number) => {
    const target = Math.max(0, currentSec + deltaSec);
    if (sourceMode === "youtube") {
      ytRef.current?.seekTo(target, isBackingPlaying);
      setCurrentSec(target);
      if (isBackingPlaying) {
        mediaAnchorRef.current = {
          mediaSec: target,
          audioCtxSec: cajonAudio.getCurrentTime(),
          playbackRate: numericSpeed,
        };
        bumpSyncEpoch();
      }
    } else if (sourceMode === "local" && audioRef.current) {
      const clamped = durationSec > 0 ? Math.min(durationSec, target) : target;
      audioRef.current.currentTime = clamped;
      setCurrentSec(clamped);
      if (isBackingPlaying) {
        mediaAnchorRef.current = {
          mediaSec: clamped,
          audioCtxSec: cajonAudio.getCurrentTime(),
          playbackRate: numericSpeed,
        };
        bumpSyncEpoch();
      }
    }
  };

  const toggleBackingPlay = () => {
    if (mixWithGroove) {
      cajonAudio.ensureContext();
    }
    if (sourceMode === "youtube") {
      if (isBackingPlaying) {
        ytRef.current?.pause();
      } else {
        onStopStandaloneMetronome();
        ytRef.current?.play();
      }
      return;
    }
    if (sourceMode === "local" && audioRef.current) {
      if (audioRef.current.paused) {
        onStopStandaloneMetronome();
        void audioRef.current.play();
      } else {
        audioRef.current.pause();
      }
    }
  };
  toggleBackingPlayRef.current = toggleBackingPlay;

  const handleSetLoopA = () => {
    const now = Math.floor(readCurrentLiveMediaSec());
    setLoopA(now);
    if (loopB !== null && loopB <= now + 1) {
      setLoopB(null);
      setLoopEnabled(false);
    }
  };

  const handleSetLoopB = () => {
    const now = Math.floor(readCurrentLiveMediaSec());
    const startA = loopA !== null && loopA < now ? loopA : Math.max(0, now - 8);
    if (now <= startA) {
      onNotify?.("Điểm B phải lớn hơn điểm A", "Phát thêm vài giây rồi bấm Lặp A–B.", "info");
      return;
    }
    setLoopA(startA);
    setLoopB(now);
    setLoopEnabled(true);
    if (sourceMode === "youtube") {
      onStopStandaloneMetronome();
      ytRef.current?.seekTo(startA, true);
    } else if (sourceMode === "local" && audioRef.current) {
      onStopStandaloneMetronome();
      audioRef.current.currentTime = startA;
      void audioRef.current.play();
    }
    if (mixWithGroove) {
      mediaAnchorRef.current = {
        mediaSec: startA,
        audioCtxSec: cajonAudio.getCurrentTime(),
        playbackRate: numericSpeed,
      };
      bumpSyncEpoch();
    }
    onNotify?.(
      `Đang lặp đoạn ${formatSecondsClock(startA)} – ${formatSecondsClock(now)}`,
      mixWithGroove
        ? "Trống mẫu sẽ tự bám lại phách 1 ở mỗi vòng lặp."
        : "Tập mượt chuyển đoạn Verse / Điệp khúc theo đúng nhạc nền.",
      "success"
    );
  };

  const handleClearLoop = () => {
    setLoopA(null);
    setLoopB(null);
    setLoopEnabled(false);
  };

  const handleSaveYoutubeUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlDraft.trim();
    if (!trimmed) {
      onUpdateSongUrl(song.id, "");
      setEditingUrl(false);
      setUrlError("");
      return;
    }
    const parsed = parseVideoUrl(trimmed);
    if (!parsed.ok) {
      setUrlError(parsed.error);
      return;
    }
    if ("playlistOnly" in parsed || parsed.source !== "youtube") {
      setUrlError("Hãy dán link 1 video YouTube (nhạc gốc, beat guitar acoustic hoặc karaoke).");
      return;
    }
    onUpdateSongUrl(song.id, parsed.canonicalUrl);
    setEditingUrl(false);
    setUrlError("");
  };

  const progression = useMemo(
    () => getGuitarProgression(song.keyNote, grooveFeel),
    [song.keyNote, grooveFeel]
  );

  const acousticSearchUrl = useMemo(() => {
    const q = encodeURIComponent(`${song.title} ${song.artist} acoustic guitar backing track`);
    return `https://www.youtube.com/results?search_query=${q}`;
  }, [song.title, song.artist]);

  const effectiveBpm = Math.round(currentBpm * numericSpeed);

  const renderMixOverlayBar = () => (
    <div className="rounded-xl border border-border bg-surface p-3">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={mixWithGroove}
            onClick={handleToggleMixWithGroove}
            className={cn(
              "inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-xs font-medium outline-hidden transition-colors",
              mixWithGroove
                ? "bg-primary text-primary-foreground hover:bg-primary-hover"
                : "bg-foreground/6 text-foreground/80 hover:bg-foreground/10 hover:text-foreground"
            )}
          >
            {mixWithGroove ? (
              <Check className="size-3.5" aria-hidden="true" />
            ) : (
              <Layers className="size-3.5" aria-hidden="true" />
            )}
            Ghép trống mẫu + Nhạc
          </button>

          {mixWithGroove ? (
            <button
              type="button"
              aria-pressed={mixClickEnabled}
              onClick={() => onChangeMixClickEnabled(!mixClickEnabled)}
              className={cn(
                "inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-medium outline-hidden transition-colors",
                mixClickEnabled
                  ? "bg-primary-light text-primary"
                  : "bg-foreground/5 text-muted hover:bg-foreground/10 hover:text-foreground"
              )}
            >
              {mixClickEnabled ? <Check className="size-3.5" aria-hidden="true" /> : null}
              Kèm Click
            </button>
          ) : null}
        </div>

        <p className="text-xs text-pretty text-muted">
          {mixWithGroove
            ? `Đang khóa trống mẫu theo nhạc (${effectiveBpm} BPM · tự giãn theo ${speed}x).`
            : "Tắt để tự đánh theo nhạc thật; bật nếu muốn nghe trống mẫu gõ đè lên bài."}
        </p>
      </div>

      {mixWithGroove ? (
        <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-border pt-2.5">
          <Button
            variant="primary"
            icon={Crosshair}
            onClick={handleCaptureDownbeat}
            className="h-9 min-h-9 rounded-lg px-3 py-1 text-xs"
          >
            Khớp phách 1 (Bùm)
          </Button>

          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              aria-label="Dịch trống mẫu sớm 25 mili giây"
              onClick={() => handleNudgeOffset(-0.025)}
              className="inline-flex h-9 cursor-pointer items-center rounded-lg border border-border-strong bg-surface px-2.5 text-xs font-medium tabular-nums text-foreground outline-hidden transition-colors hover:bg-button-hover"
            >
              -25ms
            </button>
            <button
              type="button"
              aria-label="Dịch trống mẫu trễ 25 mili giây"
              onClick={() => handleNudgeOffset(0.025)}
              className="inline-flex h-9 cursor-pointer items-center rounded-lg border border-border-strong bg-surface px-2.5 text-xs font-medium tabular-nums text-foreground outline-hidden transition-colors hover:bg-button-hover"
            >
              +25ms
            </button>
          </div>

          <span className="font-mono text-xs tabular-nums text-muted">
            {song.beatOffsetSec !== undefined
              ? `Mốc phách 1: ${formatBeatOffsetClock(song.beatOffsetSec)}`
              : "Mốc phách 1: 00:00.00 (bấm Khớp phách 1 lúc bài vào Bùm)"}
          </span>

          {song.beatOffsetSec !== undefined && song.beatOffsetSec > 0 ? (
            <button
              type="button"
              onClick={() => {
                onUpdateSongBeatOffset(song.id, undefined);
                bumpSyncEpoch();
              }}
              className="ml-auto inline-flex h-8 cursor-pointer items-center rounded-lg px-2 text-xs font-medium text-muted outline-hidden hover:bg-foreground/5 hover:text-foreground"
            >
              Về 0s
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );

  return (
    <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
      {/* Đầu thẻ bài hát */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-primary-light px-2.5 py-0.5 text-xs font-medium text-primary">
              Đang tập bài hát
            </span>
            <span className="text-xs font-medium tabular-nums text-muted">{currentBpm} BPM</span>
            {onUpdateSongBpm && currentBpm !== song.bpm ? (
              <button
                type="button"
                onClick={() => onUpdateSongBpm(song.id, currentBpm)}
                className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-border-strong bg-surface px-2 text-xs font-medium text-primary outline-hidden transition-colors hover:bg-primary-light"
              >
                Lưu {currentBpm} BPM vào bài
              </button>
            ) : null}
            {song.keyNote ? (
              <span className="text-xs text-muted">· Tone {song.keyNote}</span>
            ) : null}
            {isBackingPlaying ? (
              <StatusBadge
                tone="success"
                label={mixWithGroove && sourceMode !== "guitar" ? "Đang ghép nhạc + trống mẫu" : "Đang phát nhạc nền"}
              />
            ) : null}
          </div>
          <h2 className="mt-1.5 text-base font-semibold text-balance text-foreground">
            {song.title}{" "}
            <span className="font-normal text-muted">· {song.artist}</span>
          </h2>
          {song.structureNote ? (
            <p className="mt-1 text-sm text-pretty text-muted">{song.structureNote}</p>
          ) : null}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5 self-start">
          {!panelOpen && isBackingPlaying && sourceMode !== "guitar" ? (
            <button
              type="button"
              onClick={toggleBackingPlay}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground outline-hidden transition-colors hover:bg-primary-hover"
            >
              <Pause className="size-3.5" aria-hidden="true" />
              Tạm dừng nhạc
            </button>
          ) : null}

          <button
            type="button"
            aria-expanded={panelOpen}
            aria-controls="song-backing-panel"
            onClick={() => setPanelOpen((prev) => !prev)}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-foreground outline-hidden transition-colors hover:bg-button-hover"
          >
            <Music className="size-3.5 text-primary" aria-hidden="true" />
            {panelOpen ? "Thu gọn nhạc" : "Mở nhạc nền"}
            {panelOpen ? (
              <ChevronUp className="size-3.5 text-muted" aria-hidden="true" />
            ) : (
              <ChevronDown className="size-3.5 text-muted" aria-hidden="true" />
            )}
          </button>

          {onOpenVirtualCajon ? (
            <button
              type="button"
              onClick={onOpenVirtualCajon}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-foreground outline-hidden transition-colors hover:bg-button-hover"
            >
              <Drum className="size-3.5 text-primary" aria-hidden="true" />
              Gõ trên Trống ảo
            </button>
          ) : null}

          {onOpenStudio ? (
            <button
              type="button"
              onClick={onOpenStudio}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-foreground outline-hidden transition-colors hover:bg-button-hover"
            >
              <Disc3 className="size-3.5 text-primary" aria-hidden="true" />
              Xem lưới nhịp
            </button>
          ) : null}

          <button
            type="button"
            onClick={onDismissSong}
            aria-label="Thoát chế độ tập bài hát"
            className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-muted outline-hidden transition-colors hover:bg-foreground/5 hover:text-foreground"
          >
            <X className="size-4" aria-hidden="true" />
            Đóng bài
          </button>
        </div>
      </div>

      {/* Khu vực trình phát nhạc nền tích hợp (3 nguồn chuẩn nhạc công — đóng/mở mượt giữ mạch nhạc, luật I30) */}
      <div
        id="song-backing-panel"
        inert={!panelOpen}
        className={cn(
          "grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none",
          panelOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="mt-4 space-y-3 border-t border-border pt-4">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <SegmentedControl<BackingSourceMode>
              ariaLabel="Chọn nguồn nhạc nền tập cùng bài hát"
              value={sourceMode}
              onChange={handleSwitchMode}
              options={[
                { value: "youtube", label: "YouTube" },
                { value: "local", label: "File MP3" },
                { value: "guitar", label: "Guitar mẫu" },
              ]}
            />

            {sourceMode !== "guitar" ? (
              <span className="text-xs text-pretty text-muted">
                {mixWithGroove
                  ? "Chế độ Ghép: trống mẫu & đèn lưới nhịp tự chạy theo nhạc bài."
                  : isBackingPlaying
                    ? "Đang phát nhạc riêng (Click/trống mẫu tạm tắt để tránh lệch pha)."
                    : "Bật 'Ghép trống mẫu + Nhạc' bên dưới nếu muốn nghe trống mẫu gõ cùng bài."}
              </span>
            ) : null}
          </div>

          {/* CHẾ ĐỘ 1: NHẠC YOUTUBE NHÚNG TRỰC TIẾP */}
          {sourceMode === "youtube" ? (
            <div className="space-y-3 rounded-xl bg-background p-3 sm:p-3.5">
              {parsedYoutube && !editingUrl ? (
                <>
                  <div
                    className={cn(
                      "grid gap-3",
                      videoExpanded
                        ? "grid-cols-1"
                        : "grid-cols-1 md:grid-cols-[240px_minmax(0,1fr)] md:items-start"
                    )}
                  >
                    <div
                      className={cn(
                        "w-full",
                        videoExpanded ? "max-w-2xl" : "max-w-sm md:max-w-none"
                      )}
                    >
                      <YouTubeLessonPlayer
                        ref={ytRef}
                        videoId={parsedYoutube.videoId}
                        context="song"
                        initialPositionSec={0}
                        playbackRate={numericSpeed}
                        volume={volume}
                        loopA={loopA}
                        loopB={loopB}
                        loopEnabled={loopEnabled}
                        onTimeUpdate={handleYtTimeUpdate}
                        onPersistPosition={noopPersist}
                        onPlayStateChange={handleYtPlayState}
                      />
                    </div>

                    <div className="flex min-w-0 flex-col gap-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          variant="primary"
                          icon={isBackingPlaying ? Pause : Play}
                          onClick={toggleBackingPlay}
                          className="h-9 min-h-9 rounded-lg px-3 py-1 text-xs"
                        >
                          {isBackingPlaying ? "Tạm dừng nhạc" : "Phát nhạc bài"}
                        </Button>

                        <Button
                          variant="outline"
                          icon={RotateCcw}
                          onClick={() => seekBy(-5)}
                          className="h-9 min-h-9 rounded-lg px-2.5 py-1 text-xs"
                        >
                          -5s
                        </Button>
                        <Button
                          variant="outline"
                          icon={RotateCw}
                          onClick={() => seekBy(5)}
                          className="h-9 min-h-9 rounded-lg px-2.5 py-1 text-xs"
                        >
                          +5s
                        </Button>

                        <span className="px-1 font-mono text-xs tabular-nums text-muted">
                          {formatSecondsClock(currentSec)}
                          {durationSec > 0 ? ` / ${formatSecondsClock(durationSec)}` : ""}
                        </span>

                        <button
                          type="button"
                          onClick={() => setVideoExpanded((v) => !v)}
                          className="ml-auto inline-flex h-9 cursor-pointer items-center gap-1 rounded-lg border border-border-strong bg-surface px-2.5 text-xs font-medium text-foreground outline-hidden transition-colors hover:bg-button-hover"
                        >
                          {videoExpanded ? (
                            <>
                              <Minimize2 className="size-3.5" aria-hidden="true" />
                              Thu gọn
                            </>
                          ) : (
                            <>
                              <Maximize2 className="size-3.5" aria-hidden="true" />
                              Phóng to
                            </>
                          )}
                        </button>
                      </div>

                      {/* Tốc độ chậm/nhanh & Lặp đoạn A-B */}
                      <div className="flex flex-wrap items-center gap-2">
                        <SegmentedControl<BackingSpeed>
                          ariaLabel="Tốc độ phát nhạc nền"
                          value={speed}
                          onChange={setSpeed}
                          options={[
                            { value: "0.75", label: "0.75x" },
                            { value: "0.85", label: "0.85x" },
                            { value: "1", label: "1x" },
                            { value: "1.15", label: "1.15x" },
                          ]}
                        />
                        {speed !== "1" ? (
                          <span className="text-xs tabular-nums text-muted">
                            ~{effectiveBpm} BPM
                          </span>
                        ) : null}

                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button
                            variant={loopA !== null ? "secondary" : "outline"}
                            onClick={handleSetLoopA}
                            className="h-9 min-h-9 rounded-lg px-2.5 py-1 text-xs"
                          >
                            {loopA !== null ? `A: ${formatSecondsClock(loopA)}` : "Đặt A"}
                          </Button>
                          <Button
                            variant={loopEnabled ? "primary" : "outline"}
                            icon={Repeat}
                            onClick={handleSetLoopB}
                            className="h-9 min-h-9 rounded-lg px-2.5 py-1 text-xs"
                          >
                            {loopB !== null ? `B: ${formatSecondsClock(loopB)}` : "Lặp A–B"}
                          </Button>
                          {loopA !== null || loopB !== null ? (
                            <Button
                              variant="outline"
                              onClick={handleClearLoop}
                              className="h-9 min-h-9 rounded-lg px-2.5 py-1 text-xs"
                            >
                              Tắt lặp
                            </Button>
                          ) : null}
                        </div>
                      </div>

                      {/* Âm lượng nhạc nền & liên kết đổi beat */}
                      <div className="flex flex-col gap-2.5 border-t border-border pt-2.5 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex min-w-0 flex-1 items-center gap-2 sm:max-w-xs">
                          <Volume2 className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
                          <span className="shrink-0 text-xs text-muted">Nhạc</span>
                          <RangeSlider
                            ariaLabel="Âm lượng nhạc nền YouTube"
                            min={0}
                            max={100}
                            value={volume}
                            onChange={setVolume}
                          />
                          <span className="w-8 shrink-0 text-right text-xs tabular-nums text-muted">
                            {volume}%
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setUrlDraft(song.referenceUrl);
                              setUrlError("");
                              setEditingUrl(true);
                            }}
                            className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-border-strong bg-surface px-2.5 text-xs font-medium text-foreground outline-hidden transition-colors hover:bg-button-hover"
                          >
                            <Link2 className="size-3.5" aria-hidden="true" />
                            Đổi link Beat
                          </button>
                          <a
                            href={acousticSearchUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-border-strong bg-surface px-2.5 text-xs font-medium text-foreground outline-hidden transition-colors hover:bg-button-hover"
                          >
                            <Search className="size-3.5" aria-hidden="true" />
                            Tìm bản Acoustic
                          </a>
                          <a
                            href={parsedYoutube.canonicalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-muted outline-hidden transition-colors hover:bg-foreground/5 hover:text-foreground"
                          >
                            <ExternalLink className="size-3.5" aria-hidden="true" />
                            YouTube
                          </a>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Thanh Ghép trống mẫu + Nhạc bài & Khớp phách 1 */}
                  {renderMixOverlayBar()}
                </>
              ) : (
                <form onSubmit={handleSaveYoutubeUrl} className="space-y-2.5">
                  {song.referenceUrl && !parsedYoutube && /^https?:\/\//i.test(song.referenceUrl) ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-xs">
                      <span className="text-pretty text-muted">
                        Bài này đang gắn link ngoài YouTube. Bạn có thể mở ở tab mới hoặc dán link YouTube bên dưới để phát trực tiếp.
                      </span>
                      <a
                        href={song.referenceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-border-strong bg-surface px-2.5 font-medium text-foreground outline-hidden hover:bg-button-hover"
                      >
                        <ExternalLink className="size-3.5" aria-hidden="true" />
                        Mở nhạc mẫu
                      </a>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="song-yt-url"
                      className="w-fit cursor-pointer text-xs font-medium text-foreground"
                    >
                      Dán link YouTube (bản gốc, Acoustic Guitar không trống hoặc Karaoke)
                    </label>
                    <a
                      href={acousticSearchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-primary outline-hidden hover:underline"
                    >
                      <Search className="size-3.5" aria-hidden="true" />
                      Tìm bản Acoustic / Beat trên YouTube
                    </a>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      id="song-yt-url"
                      type="text"
                      inputMode="url"
                      value={urlDraft}
                      onChange={(e) => {
                        setUrlDraft(e.target.value);
                        setUrlError("");
                      }}
                      placeholder="https://www.youtube.com/watch?v=... hoặc https://youtu.be/..."
                      className="h-11 min-w-0 flex-1 rounded-xl border border-border-strong bg-surface px-3 text-base text-foreground outline-hidden placeholder:text-muted focus:border-focus focus:ring-2 focus:ring-focus md:h-10 md:text-sm"
                    />
                    <div className="flex items-center gap-2">
                      <Button type="submit" variant="primary" className="min-h-10">
                        Lưu link nhạc
                      </Button>
                      {parsedYoutube ? (
                        <Button
                          type="button"
                          variant="secondary"
                          className="min-h-10"
                          onClick={() => {
                            setEditingUrl(false);
                            setUrlError("");
                          }}
                        >
                          Huỷ
                        </Button>
                      ) : null}
                    </div>
                  </div>
                  {urlError ? <p className="text-xs text-rose-700">{urlError}</p> : null}
                </form>
              )}
            </div>
          ) : null}

          {/* CHẾ ĐỘ 2: FILE NHẠC MP3 / WAV TỪ MÁY (OFFLINE, KHÔNG UPLOAD) */}
          {sourceMode === "local" ? (
            <div className="space-y-3 rounded-xl bg-background p-3 sm:p-3.5">
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*,.mp3,.wav,.m4a,.ogg"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    onSelectLocalTrack(song.id, file);
                  }
                  e.target.value = "";
                }}
              />

              {!activeLocalTrack ? (
                <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground">
                      Mở file nhạc nền / Drumless MP3 từ máy tính hoặc điện thoại
                    </p>
                    <p className="mt-0.5 text-xs text-pretty text-muted">
                      Phát trực tiếp trong trình duyệt (không tải lên mạng), hỗ trợ ghép trống mẫu, làm chậm giữ đúng cao độ và lặp đoạn A–B.
                    </p>
                  </div>
                  <Button
                    variant="primary"
                    icon={Upload}
                    onClick={() => fileInputRef.current?.click()}
                    className="shrink-0"
                  >
                    Chọn file MP3 / WAV
                  </Button>
                </div>
              ) : (
                <>
                  <div className="space-y-2.5">
                    <audio
                      ref={audioRef}
                      src={activeLocalTrack.url}
                      preload="metadata"
                      onLoadedMetadata={(e) => {
                        const dur = e.currentTarget.duration;
                        if (Number.isFinite(dur)) setDurationSec(dur);
                        e.currentTarget.volume = Math.max(0, Math.min(1, volume / 100));
                        e.currentTarget.playbackRate = numericSpeed;
                      }}
                      onPlay={(e) => {
                        setIsBackingPlaying(true);
                        onStopStandaloneMetronome();
                        if (mixWithGroove) {
                          cajonAudio.ensureContext();
                        }
                        mediaAnchorRef.current = {
                          mediaSec: e.currentTarget.currentTime,
                          audioCtxSec: cajonAudio.getCurrentTime(),
                          playbackRate: numericSpeed,
                        };
                        bumpSyncEpoch();
                      }}
                      onPause={() => {
                        setIsBackingPlaying(false);
                        mediaAnchorRef.current = null;
                      }}
                      onEnded={() => {
                        setIsBackingPlaying(false);
                        mediaAnchorRef.current = null;
                      }}
                      onError={() => {
                        setIsBackingPlaying(false);
                        mediaAnchorRef.current = null;
                        onNotify?.(
                          "Không phát được file âm thanh này",
                          "Hãy kiểm tra định dạng MP3 / WAV / M4A hoặc chọn file khác.",
                          "info"
                        );
                      }}
                      onTimeUpdate={(e) => {
                        const curr = e.currentTarget.currentTime;
                        setCurrentSec(curr);
                        if (
                          loopEnabled &&
                          loopA !== null &&
                          loopB !== null &&
                          loopB > loopA + 0.4 &&
                          curr >= loopB
                        ) {
                          e.currentTarget.currentTime = loopA;
                          mediaAnchorRef.current = {
                            mediaSec: loopA,
                            audioCtxSec: cajonAudio.getCurrentTime(),
                            playbackRate: numericSpeed,
                          };
                          bumpSyncEpoch();
                        }
                      }}
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <Music className="size-4 shrink-0 text-primary" aria-hidden="true" />
                        <span className="truncate text-sm font-medium text-foreground">
                          {activeLocalTrack.fileName}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-border-strong bg-surface px-2.5 text-xs font-medium text-foreground outline-hidden hover:bg-button-hover"
                        >
                          Đổi file
                        </button>
                        <button
                          type="button"
                          aria-label="Gỡ file nhạc nền"
                          onClick={() => {
                            audioRef.current?.pause();
                            setIsBackingPlaying(false);
                            mediaAnchorRef.current = null;
                            onClearLocalTrack();
                          }}
                          className="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg text-muted outline-hidden hover:bg-rose-500/10 hover:text-rose-700"
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {/* Thanh tua thời gian */}
                    <div className="flex items-center gap-2.5">
                      <span className="w-11 shrink-0 font-mono text-xs tabular-nums text-muted">
                        {formatSecondsClock(currentSec)}
                      </span>
                      <RangeSlider
                        ariaLabel="Tua vị trí bài nhạc nền"
                        min={0}
                        max={Math.max(1, Math.floor(durationSec))}
                        value={Math.min(Math.floor(durationSec || 1), Math.floor(currentSec))}
                        onChange={(nextSec) => {
                          if (audioRef.current) {
                            audioRef.current.currentTime = nextSec;
                          }
                          setCurrentSec(nextSec);
                          if (isBackingPlaying) {
                            mediaAnchorRef.current = {
                              mediaSec: nextSec,
                              audioCtxSec: cajonAudio.getCurrentTime(),
                              playbackRate: numericSpeed,
                            };
                            bumpSyncEpoch();
                          }
                        }}
                      />
                      <span className="w-11 shrink-0 text-right font-mono text-xs tabular-nums text-muted">
                        {formatSecondsClock(durationSec)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="primary"
                        icon={isBackingPlaying ? Pause : Play}
                        onClick={toggleBackingPlay}
                        className="h-9 min-h-9 rounded-lg px-3 py-1 text-xs"
                      >
                        {isBackingPlaying ? "Tạm dừng" : "Phát file"}
                      </Button>
                      <Button
                        variant="outline"
                        icon={RotateCcw}
                        onClick={() => seekBy(-5)}
                        className="h-9 min-h-9 rounded-lg px-2.5 py-1 text-xs"
                      >
                        -5s
                      </Button>
                      <Button
                        variant="outline"
                        icon={RotateCw}
                        onClick={() => seekBy(5)}
                        className="h-9 min-h-9 rounded-lg px-2.5 py-1 text-xs"
                      >
                        +5s
                      </Button>

                      <SegmentedControl<BackingSpeed>
                        ariaLabel="Tốc độ phát file nhạc"
                        value={speed}
                        onChange={setSpeed}
                        options={[
                          { value: "0.75", label: "0.75x" },
                          { value: "0.85", label: "0.85x" },
                          { value: "1", label: "1x" },
                          { value: "1.15", label: "1.15x" },
                        ]}
                      />
                      {speed !== "1" ? (
                        <span className="text-xs tabular-nums text-muted">
                          ~{effectiveBpm} BPM
                        </span>
                      ) : null}

                      <Button
                        variant={loopA !== null ? "secondary" : "outline"}
                        onClick={handleSetLoopA}
                        className="h-9 min-h-9 rounded-lg px-2.5 py-1 text-xs"
                      >
                        {loopA !== null ? `A: ${formatSecondsClock(loopA)}` : "Đặt A"}
                      </Button>
                      <Button
                        variant={loopEnabled ? "primary" : "outline"}
                        icon={Repeat}
                        onClick={handleSetLoopB}
                        className="h-9 min-h-9 rounded-lg px-2.5 py-1 text-xs"
                      >
                        {loopB !== null ? `B: ${formatSecondsClock(loopB)}` : "Lặp A–B"}
                      </Button>
                      {loopA !== null || loopB !== null ? (
                        <Button
                          variant="outline"
                          onClick={handleClearLoop}
                          className="h-9 min-h-9 rounded-lg px-2.5 py-1 text-xs"
                        >
                          Tắt lặp
                        </Button>
                      ) : null}

                      <div className="flex min-w-36 flex-1 items-center gap-2 sm:ml-auto sm:max-w-44">
                        <Volume2 className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
                        <RangeSlider
                          ariaLabel="Âm lượng file nhạc nền"
                          min={0}
                          max={100}
                          value={volume}
                          onChange={setVolume}
                        />
                        <span className="w-8 shrink-0 text-right text-xs tabular-nums text-muted">
                          {volume}%
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Thanh Ghép trống mẫu + File MP3 & Khớp phách 1 */}
                  {renderMixOverlayBar()}
                </>
              )}
            </div>
          ) : null}

          {/* CHẾ ĐỘ 3: NHẠC ĐỆM GUITAR ACOUSTIC ĐÚNG GIỌNG KHỚP METRONOME 100% */}
          {sourceMode === "guitar" ? (
            <div className="flex flex-col gap-3 rounded-xl bg-background p-3 sm:flex-row sm:items-center sm:justify-between sm:p-3.5">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Guitar className="size-4 shrink-0 text-primary" aria-hidden="true" />
                  <p className="text-sm font-medium text-foreground">
                    Đệm Guitar Acoustic giọng {progression.displayKey}:{" "}
                    <span className="font-mono text-primary">
                      {progression.chordNames.join(" – ")}
                    </span>
                  </p>
                </div>
                <p className="mt-1 text-xs text-pretty text-muted">
                  Khớp tuyệt đối {currentBpm} BPM với Click, Gap Click và Tự ghép 3+1 Câu báo, dùng khi muốn tập tách nhịp thật chắc trước khi ráp nhạc gốc.
                </p>
              </div>

              <Button
                variant={isStandalonePlaying && guitarEnabled ? "secondary" : "primary"}
                icon={isStandalonePlaying && guitarEnabled ? Pause : Play}
                onClick={() => {
                  if (isStandalonePlaying && guitarEnabled) {
                    onStopStandaloneMetronome();
                  } else {
                    onStartGuitarWithMetronome();
                  }
                }}
                className="shrink-0"
              >
                {isStandalonePlaying && guitarEnabled
                  ? "Dừng đệm Guitar"
                  : "Bật đệm Guitar + Nhịp"}
              </Button>
            </div>
          ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
