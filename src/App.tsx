import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Compass, Disc3, Drum, ListMusic, Music2, PlaySquare } from "lucide-react";
import { cajonAudio } from "./audio/cajonAudio";
import { CORO_SYLLABUS_SESSIONS } from "./data/curriculum";
import { GROOVE_PRESETS } from "./data/grooves";
import { ROADMAP_STAGES } from "./data/roadmap";
import { DEFAULT_SONGS } from "./data/songs";
import { useLocalStorageState } from "./hooks/useLocalStorageState";
import type {
  GrooveMastery,
  GrooveTierKey,
  NotationMode,
  PracticeSessionLog,
  RecordedTake,
  SongItem,
  StudioContextSong,
  StudioLaunchOptions,
  StudioLaunchRequest,
  VideoLesson,
} from "./types/cajon";
import {
  parseAndSanitizeBackup,
  sanitizeBpm,
  sanitizeCompletedSyllabusIds,
  sanitizeCompletedTaskIds,
  sanitizeGrooveId,
  sanitizeLessons,
  sanitizeMasteryMap,
  sanitizeNotationMode,
  sanitizeSessionLogs,
  sanitizeSongs,
  sanitizeTabId,
  sanitizeTierKey,
  type AppTabId,
} from "./utils/backup";
import { cn } from "./components/ui/Button";
import { ProductBrand, ProductMark } from "./components/ui/ProductBrand";
import { ScrollbarAutohide } from "./components/ui/ScrollbarAutohide";
import { ToastBanner, type ToastState } from "./components/ui/ToastBanner";
import type { LocalBackingTrack } from "./components/SongBackingPlayer";
import { GrooveLibraryView } from "./views/GrooveLibraryView";
import { LessonsView } from "./views/LessonsView";
import { PracticeStudioView } from "./views/PracticeStudioView";
import { RoadmapView } from "./views/RoadmapView";
import { SongsView } from "./views/SongsView";
import { VirtualCajonView } from "./views/VirtualCajonView";

type TabId = AppTabId;

const DEFAULT_MASTERY: Record<string, GrooveMastery> = {
  "pop-basic": "reviewing",
  "ballad-44": "reviewing",
  "slow-rock-68": "unlearned",
};

const NAV_ITEMS: Array<{
  id: TabId;
  label: string;
  mobileLabel: string;
  title: string;
  icon: typeof Disc3;
}> = [
  {
    id: "studio",
    label: "Phòng tập nhịp",
    mobileLabel: "Tập nhịp",
    title: "Phòng tập nhịp",
    icon: Disc3,
  },
  {
    id: "virtual",
    label: "Trống Cajon ảo",
    mobileLabel: "Trống ảo",
    title: "Trống Cajon ảo",
    icon: Drum,
  },
  {
    id: "lessons",
    label: "Bài giảng Coro",
    mobileLabel: "Bài giảng",
    title: "Bài giảng Coro",
    icon: PlaySquare,
  },
  {
    id: "grooves",
    label: "Thư viện điệu Coro",
    mobileLabel: "Điệu",
    title: "Thư viện điệu Coro",
    icon: Music2,
  },
  {
    id: "songs",
    label: "Sổ bài hát",
    mobileLabel: "Bài hát",
    title: "Sổ bài hát",
    icon: ListMusic,
  },
  {
    id: "roadmap",
    label: "Lộ trình & Band",
    mobileLabel: "Lộ trình",
    title: "Lộ trình & Chuẩn bị Band",
    icon: Compass,
  },
];

const DEFAULT_COMPLETED_TASKS = ["s1-posture"];
const sanitizeActiveTabState = (raw: unknown) => sanitizeTabId(raw, "studio");
const sanitizeGrooveState = (raw: unknown) => sanitizeGrooveId(raw, "pop-basic");
const sanitizeBpmState = (raw: unknown) => sanitizeBpm(raw, 88);
const sanitizeTierState = (raw: unknown) => sanitizeTierKey(raw, "basic");
const sanitizeNotationState = (raw: unknown) => sanitizeNotationMode(raw, "coro");
const sanitizeMasteryState = (raw: unknown) => sanitizeMasteryMap(raw, DEFAULT_MASTERY);
const sanitizeSongsState = (raw: unknown) => sanitizeSongs(raw, DEFAULT_SONGS);
const sanitizeLessonsState = (raw: unknown) => sanitizeLessons(raw, []);
const sanitizeTasksState = (raw: unknown) =>
  sanitizeCompletedTaskIds(raw, DEFAULT_COMPLETED_TASKS);
const sanitizeSyllabusState = (raw: unknown) => sanitizeCompletedSyllabusIds(raw, []);
const sanitizeLogsState = (raw: unknown) => sanitizeSessionLogs(raw, []);

export function App() {
  const [activeTab, setActiveTab] = useLocalStorageState<TabId>(
    "cajon_active_tab",
    "studio",
    sanitizeActiveTabState
  );

  // Đồng bộ tham số ?tab= trên URL lúc mở trang và khi chuyển tab
  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get("tab");
    if (
      param === "studio" ||
      param === "virtual" ||
      param === "lessons" ||
      param === "grooves" ||
      param === "songs" ||
      param === "roadmap"
    ) {
      setActiveTab(param);
    }
  }, [setActiveTab]);

  const navigateTab = useCallback(
    (nextTab: TabId) => {
      setActiveTab(nextTab);
      try {
        const url = new URL(window.location.href);
        url.searchParams.set("tab", nextTab);
        window.history.replaceState(null, "", url.toString());
      } catch {
        // Bỏ qua nếu môi trường không cho sửa history
      }
    },
    [setActiveTab]
  );
  const [selectedGrooveId, setSelectedGrooveId] = useLocalStorageState<string>(
    "cajon_selected_groove",
    "pop-basic",
    sanitizeGrooveState
  );
  const [bpm, setBpm] = useLocalStorageState<number>("cajon_bpm", 88, sanitizeBpmState);
  const [activeTier, setActiveTier] = useLocalStorageState<GrooveTierKey>(
    "cajon_active_tier",
    "basic",
    sanitizeTierState
  );
  const [notationMode, setNotationMode] = useLocalStorageState<NotationMode>(
    "cajon_notation_mode",
    "coro",
    sanitizeNotationState
  );
  const [masteryMap, setMasteryMap] = useLocalStorageState<Record<string, GrooveMastery>>(
    "cajon_groove_mastery",
    DEFAULT_MASTERY,
    sanitizeMasteryState
  );
  const [songs, setSongs] = useLocalStorageState<SongItem[]>(
    "cajon_songs_v1",
    DEFAULT_SONGS,
    sanitizeSongsState
  );
  const [lessons, setLessons] = useLocalStorageState<VideoLesson[]>(
    "cajon_lessons_v1",
    [],
    sanitizeLessonsState
  );
  const [completedTaskIds, setCompletedTaskIds] = useLocalStorageState<string[]>(
    "cajon_roadmap_tasks",
    DEFAULT_COMPLETED_TASKS,
    sanitizeTasksState
  );
  const [completedSyllabusIds, setCompletedSyllabusIds] = useLocalStorageState<string[]>(
    "cajon_syllabus_done_v1",
    [],
    sanitizeSyllabusState
  );
  const [sessionLogs, setSessionLogs] = useLocalStorageState<PracticeSessionLog[]>(
    "cajon_session_logs",
    [],
    sanitizeLogsState
  );

  const [activeSong, setActiveSong] = useState<StudioContextSong | null>(null);
  const [studioLaunchRequest, setStudioLaunchRequest] = useState<StudioLaunchRequest | null>(null);
  const launchSeqRef = useRef(0);
  const [localBackingTrack, setLocalBackingTrack] = useState<LocalBackingTrack | null>(null);
  const [songMixWithGroove, setSongMixWithGroove] = useState(false);
  const [songMixClickEnabled, setSongMixClickEnabled] = useState(false);
  const [takes, setTakes] = useState<RecordedTake[]>([]);
  const [activeSeconds, setActiveSeconds] = useState(0);
  const [toast, setToast] = useState<ToastState | null>(null);

  // Tự bổ sung link YouTube mẫu & chuẩn hoá 1 lần metadata bài mặc định v1 -> v2 (không đè bài người dùng tự thêm/sửa)
  useEffect(() => {
    const defaultById = new Map(DEFAULT_SONGS.map((s) => [s.id, s]));
    const alreadyMigratedV2 = (() => {
      try {
        return window.localStorage.getItem("cajon_songs_migrated_v2") === "1";
      } catch {
        return true;
      }
    })();

    const alreadyMigratedV3 = (() => {
      try {
        return window.localStorage.getItem("cajon_songs_migrated_v3") === "1";
      } catch {
        return true;
      }
    })();

    setSongs((prev) => {
      let changed = false;
      const next = prev.map((song) => {
        const fresh = defaultById.get(song.id);
        if (!fresh) return song;

        if (!alreadyMigratedV2) {
          // Chuẩn hoá các bài mặc định cũ chưa bị chỉnh sửa (ví dụ: Nhật Ký Của Mẹ sai nhịp 3/4 -> Em Dạo Này, Diễm Xưa sai 6/8 -> Hạ Trắng)
          const isOldV1Entry =
            (song.id === "song-4" && song.title.startsWith("Diễm Xưa") && song.grooveId === "slow-rock-68") ||
            (song.id === "song-9" && song.title === "Nhật Ký Của Mẹ" && song.grooveId === "valse-34") ||
            (song.id === "song-2" && song.keyNote === "G trưởng") ||
            (song.id === "song-3" && song.keyNote === "F trưởng") ||
            (song.id === "song-5" && song.keyNote === "A thứ") ||
            (song.id === "song-6" && song.bpm === 72) ||
            (song.id === "song-11" && song.keyNote === "D trưởng") ||
            (song.id === "song-12" && song.keyNote === "C# thứ");
          if (isOldV1Entry) {
            changed = true;
            return { ...fresh, status: song.status };
          }
        }

        if (!alreadyMigratedV3 && song.id === "song-4" && song.title === "Hạ Trắng" && song.bpm === 68) {
          changed = true;
          return { ...song, bpm: fresh.bpm, structureNote: fresh.structureNote };
        }

        if (!song.referenceUrl && fresh.referenceUrl) {
          changed = true;
          return { ...song, referenceUrl: fresh.referenceUrl };
        }
        return song;
      });

      if (!alreadyMigratedV2) {
        const existingIds = new Set(next.map((s) => s.id));
        for (const extraId of ["song-13", "song-14"]) {
          const extra = defaultById.get(extraId);
          if (extra && !existingIds.has(extraId)) {
            next.push(extra);
            changed = true;
          }
        }
        try {
          window.localStorage.setItem("cajon_songs_migrated_v2", "1");
        } catch {
          // Ignore storage quota issues
        }
      }

      if (!alreadyMigratedV3) {
        try {
          window.localStorage.setItem("cajon_songs_migrated_v3", "1");
        } catch {
          // Ignore
        }
      }

      return changed ? next : prev;
    });
  }, [setSongs]);

  // Tải trước 27 mẫu thu âm studio thật (Kick, Snare, Hi-Hat Acoustic) để phát tức thì 0ms
  useEffect(() => {
    cajonAudio.preloadSamples();
  }, []);
  const toastSeqRef = useRef(0);

  // Giải phóng blob URL của các bản thu âm & file nhạc nền khi đóng tab trình duyệt
  const takesRef = useRef<RecordedTake[]>([]);
  takesRef.current = takes;
  const localTrackRef = useRef<LocalBackingTrack | null>(null);
  localTrackRef.current = localBackingTrack;
  useEffect(() => {
    return () => {
      takesRef.current.forEach((t) => URL.revokeObjectURL(t.url));
      if (localTrackRef.current) URL.revokeObjectURL(localTrackRef.current.url);
    };
  }, []);

  const notify = useCallback(
    (message: string, detail?: string, tone: "success" | "info" = "info") => {
      toastSeqRef.current += 1;
      setToast({ id: toastSeqRef.current, message, detail, tone });
    },
    []
  );

  const dismissToast = useCallback(() => setToast(null), []);

  const currentNav = useMemo(
    () => NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0],
    [activeTab]
  );

  const handleSendToStudio = (
    grooveId: string,
    tier: GrooveTierKey,
    nextBpm: number,
    launchOptions?: StudioLaunchOptions
  ) => {
    setSelectedGrooveId(grooveId);
    setActiveTier(tier);
    setBpm(nextBpm);
    setActiveSong(null);
    if (launchOptions) {
      launchSeqRef.current += 1;
      setStudioLaunchRequest({ seq: launchSeqRef.current, options: launchOptions });
    } else {
      setStudioLaunchRequest(null);
    }
    navigateTab("studio");
    const found = GROOVE_PRESETS.find((g) => g.id === grooveId);
    notify("Đã mở bài tập trong Phòng tập", found ? `${found.name} · ${nextBpm} BPM` : undefined, "success");
  };

  const handlePracticeSong = (song: SongItem) => {
    setSelectedGrooveId(song.grooveId);
    setBpm(song.bpm);
    setActiveTier("variation");
    setStudioLaunchRequest(null);
    setActiveSong({
      id: song.id,
      title: song.title,
      artist: song.artist,
      grooveId: song.grooveId,
      bpm: song.bpm,
      keyNote: song.keyNote,
      structureNote: song.structureNote,
      referenceUrl: song.referenceUrl,
      beatOffsetSec: song.beatOffsetSec,
    });
    navigateTab("studio");
    notify("Đã nạp cấu hình & nhạc bài hát", `${song.title} · ${song.bpm} BPM`, "success");
  };

  const handleSelectLocalBackingTrack = useCallback(
    (songId: string, file: File) => {
      const nextUrl = URL.createObjectURL(file);
      setLocalBackingTrack((prev) => {
        if (prev) URL.revokeObjectURL(prev.url);
        return { songId, fileName: file.name, url: nextUrl };
      });
      notify("Đã nạp file nhạc nền từ máy", file.name, "success");
    },
    [notify]
  );

  const handleClearLocalBackingTrack = useCallback(() => {
    setLocalBackingTrack((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return null;
    });
  }, []);

  const handleUpdateSongReferenceUrl = useCallback(
    (songId: string, nextUrl: string) => {
      setSongs((prev) =>
        prev.map((s) =>
          s.id === songId
            ? {
                ...s,
                referenceUrl: nextUrl,
                beatOffsetSec: s.referenceUrl !== nextUrl ? undefined : s.beatOffsetSec,
                updatedAt: new Date().toISOString().slice(0, 10),
              }
            : s
        )
      );
      setActiveSong((prev) =>
        prev && prev.id === songId
          ? {
              ...prev,
              referenceUrl: nextUrl,
              beatOffsetSec: prev.referenceUrl !== nextUrl ? undefined : prev.beatOffsetSec,
            }
          : prev
      );
      notify(
        nextUrl ? "Đã lưu link nhạc nền cho bài hát" : "Đã gỡ link nhạc nền",
        undefined,
        "success"
      );
    },
    [notify, setSongs]
  );

  const handleUpdateSongBeatOffset = useCallback(
    (songId: string, nextOffsetSec: number | undefined) => {
      const cleaned =
        typeof nextOffsetSec === "number" && Number.isFinite(nextOffsetSec) && nextOffsetSec >= 0
          ? Number(nextOffsetSec.toFixed(3))
          : undefined;
      setSongs((prev) =>
        prev.map((s) => (s.id === songId ? { ...s, beatOffsetSec: cleaned } : s))
      );
      setActiveSong((prev) =>
        prev && prev.id === songId ? { ...prev, beatOffsetSec: cleaned } : prev
      );
    },
    [setSongs]
  );

  const handleUpdateSongBpm = useCallback(
    (songId: string, nextBpm: number) => {
      const clamped = sanitizeBpm(nextBpm, 88);
      setSongs((prev) =>
        prev.map((s) =>
          s.id === songId
            ? { ...s, bpm: clamped, updatedAt: new Date().toISOString().slice(0, 10) }
            : s
        )
      );
      setActiveSong((prev) => (prev && prev.id === songId ? { ...prev, bpm: clamped } : prev));
      notify("Đã lưu tốc độ BPM mới vào bài hát", `${clamped} BPM`, "success");
    },
    [notify, setSongs]
  );

  const handlePracticeLesson = (
    grooveId: string,
    nextBpm: number,
    targetTab: "studio" | "virtual",
    tier: GrooveTierKey = "basic",
    launchOptions?: StudioLaunchOptions
  ) => {
    setSelectedGrooveId(grooveId);
    setBpm(nextBpm);
    setActiveTier(tier);
    setActiveSong(null);
    if (targetTab === "studio" && launchOptions) {
      launchSeqRef.current += 1;
      setStudioLaunchRequest({ seq: launchSeqRef.current, options: launchOptions });
    } else {
      setStudioLaunchRequest(null);
    }
    navigateTab(targetTab);
    const found = GROOVE_PRESETS.find((g) => g.id === grooveId);
    notify(
      targetTab === "virtual" ? "Đã mở điệu trên Trống Coro ảo" : "Đã mở bài tập trong Phòng tập",
      found ? `${found.name} · ${nextBpm} BPM` : undefined,
      "success"
    );
  };

  const handleLogPracticeMinutes = (minutes: number, grooveName: string, currentBpm: number) => {
    const now = new Date();
    const dateIso = `${String(now.getHours()).padStart(2, "0")}:${String(
      now.getMinutes()
    ).padStart(2, "0")} · ${String(now.getDate()).padStart(2, "0")}/${String(
      now.getMonth() + 1
    ).padStart(2, "0")}/${now.getFullYear()}`;
    const entry: PracticeSessionLog = {
      id: `log-${Date.now()}`,
      dateIso,
      minutes,
      grooveName,
      bpm: currentBpm,
      note: "",
    };
    setSessionLogs((prev) => [entry, ...prev]);
    notify("Đã lưu buổi tập", `${grooveName} · ${minutes} phút`, "success");
  };

  const handleExportBackup = () => {
    const payload = {
      version: 2,
      exportedAt: new Date().toISOString(),
      masteryMap,
      songs,
      lessons,
      completedTaskIds,
      completedSyllabusIds,
      sessionLogs,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `nhip-cajon-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify("Đã xuất file sao lưu JSON", undefined, "success");
  };

  const handleImportBackup = (jsonText: string) => {
    const result = parseAndSanitizeBackup(jsonText);
    if (!result.ok) {
      notify("File sao lưu không hợp lệ", result.error);
      return;
    }

    const { data } = result;
    if (data.masteryMap) {
      setMasteryMap(data.masteryMap);
    }
    if (data.songs) {
      setSongs(data.songs);
      setActiveSong((prev) =>
        prev && data.songs?.some((s) => s.id === prev.id) ? prev : null
      );
    }
    if (data.lessons) {
      setLessons(data.lessons);
    }
    if (data.completedTaskIds) {
      setCompletedTaskIds(data.completedTaskIds);
    }
    if (data.completedSyllabusIds) {
      setCompletedSyllabusIds(data.completedSyllabusIds);
    }
    if (data.sessionLogs) {
      setSessionLogs(data.sessionLogs);
    }

    notify("Đã khôi phục dữ liệu từ file sao lưu", undefined, "success");
  };

  const handleResetAllData = () => {
    setMasteryMap(DEFAULT_MASTERY);
    setSongs(DEFAULT_SONGS);
    setLessons([]);
    setCompletedTaskIds(["s1-posture"]);
    setCompletedSyllabusIds([]);
    setSessionLogs([]);
    setActiveSong(null);
    setStudioLaunchRequest(null);
    handleClearLocalBackingTrack();
    notify("Đã đặt lại toàn bộ dữ liệu gốc");
  };

  const totalRoadmapTasks = useMemo(
    () => ROADMAP_STAGES.reduce((acc, s) => acc + s.tasks.length, 0),
    []
  );
  const completedLessonsCount = lessons.filter((l) => l.completed).length;

  const getCountForNav = (id: TabId): string | null => {
    if (id === "lessons") {
      return lessons.length > 0
        ? `${completedLessonsCount}/${lessons.length}`
        : `${completedSyllabusIds.length}/${CORO_SYLLABUS_SESSIONS.length}`;
    }
    if (id === "grooves") return `${GROOVE_PRESETS.length}`;
    if (id === "songs") return `${songs.length}`;
    if (id === "roadmap") return `${completedTaskIds.length}/${totalRoadmapTasks}`;
    return null;
  };

  return (
    <div className="flex min-h-dvh w-full bg-background text-foreground">
      <ScrollbarAutohide />

      {/* Sidebar trái cố định cho Desktop (>= lg) */}
      <aside className="hidden w-60 shrink-0 flex-col bg-surface lg:flex">
        <div className="flex h-16 shrink-0 items-center border-b border-border px-4">
          <ProductBrand name="Nhịp Cajon" />
        </div>

        <nav aria-label="Điều hướng chính" className="flex flex-1 flex-col gap-1 px-3 py-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const countText = getCountForNav(item.id);
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? "page" : undefined}
                onClick={() => navigateTab(item.id)}
                className={cn(
                  "flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 text-left text-sm whitespace-nowrap outline-hidden transition-colors",
                  isActive
                    ? "bg-primary-light font-medium text-primary"
                    : "text-foreground/70 hover:bg-item-hover hover:text-foreground"
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                {countText ? (
                  <span
                    className={cn(
                      "ml-auto shrink-0 text-xs tabular-nums",
                      isActive ? "text-primary" : "text-muted"
                    )}
                  >
                    {countText}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-border p-4">
          <p className="text-xs font-medium text-foreground">Ôn nền tảng Coro Cajon</p>
          <p className="mt-1 text-xs text-pretty text-muted">
            Chậm chắc với Click trước, sau đó ghép Câu báo và Gap Click để đi band.
          </p>
        </div>
      </aside>

      {/* Vùng nội dung chính */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Thanh Header nối liền đường kẻ ngang với đầu Sidebar */}
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-border bg-surface px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground lg:hidden">
              <ProductMark className="size-5" />
            </span>
            <h1 className="truncate text-base font-semibold text-foreground">
              {currentNav.title}
            </h1>
          </div>

          <div className="flex shrink-0 items-center gap-3">
            <span className="hidden text-xs tabular-nums text-muted sm:inline">
              {GROOVE_PRESETS.find((g) => g.id === selectedGrooveId)?.shortName ?? "Pop"} · {bpm} BPM
            </span>
            {activeTab !== "virtual" ? (
              <button
                type="button"
                onClick={() => navigateTab("virtual")}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-border-strong bg-surface px-3 text-xs font-medium text-foreground outline-hidden transition-colors hover:bg-button-hover"
              >
                <Drum className="size-3.5 text-primary" aria-hidden="true" />
                Trống Coro ảo
              </button>
            ) : null}
          </div>
        </header>

        {/* Thân trang */}
        <main className="w-full max-w-[1440px] flex-1 p-4 pb-24 sm:p-6 lg:pb-8">

          {activeTab === "studio" ? (
            <PracticeStudioView
              selectedGrooveId={selectedGrooveId}
              onSelectGroove={setSelectedGrooveId}
              bpm={bpm}
              onChangeBpm={setBpm}
              activeTier={activeTier}
              onChangeTier={setActiveTier}
              notationMode={notationMode}
              onChangeNotationMode={setNotationMode}
              launchRequest={studioLaunchRequest}
              onConsumeLaunchRequest={() => setStudioLaunchRequest(null)}
              activeSong={activeSong}
              onDismissSong={() => setActiveSong(null)}
              localBackingTrack={localBackingTrack}
              onSelectLocalBackingTrack={handleSelectLocalBackingTrack}
              onClearLocalBackingTrack={handleClearLocalBackingTrack}
              onUpdateSongUrl={handleUpdateSongReferenceUrl}
              onUpdateSongBeatOffset={handleUpdateSongBeatOffset}
              onUpdateSongBpm={handleUpdateSongBpm}
              songMixWithGroove={songMixWithGroove}
              onChangeSongMixWithGroove={setSongMixWithGroove}
              songMixClickEnabled={songMixClickEnabled}
              onChangeSongMixClickEnabled={setSongMixClickEnabled}
              activeSeconds={activeSeconds}
              onTickSecond={() => setActiveSeconds((s) => s + 1)}
              onResetSeconds={() => setActiveSeconds(0)}
              takes={takes}
              onAddTake={(take) => setTakes((prev) => [take, ...prev])}
              onDeleteTake={(id) => {
                setTakes((prev) => {
                  const target = prev.find((t) => t.id === id);
                  if (target) URL.revokeObjectURL(target.url);
                  return prev.filter((t) => t.id !== id);
                });
              }}
              onLogPracticeMinutes={handleLogPracticeMinutes}
              onOpenVirtualCajon={() => navigateTab("virtual")}
              onNotify={notify}
            />
          ) : null}

          {activeTab === "virtual" ? (
            <VirtualCajonView
              selectedGrooveId={selectedGrooveId}
              onSelectGroove={setSelectedGrooveId}
              bpm={bpm}
              onChangeBpm={setBpm}
              activeTier={activeTier}
              onChangeTier={setActiveTier}
              notationMode={notationMode}
              activeSong={activeSong}
              onDismissSong={() => setActiveSong(null)}
              localBackingTrack={localBackingTrack}
              onSelectLocalBackingTrack={handleSelectLocalBackingTrack}
              onClearLocalBackingTrack={handleClearLocalBackingTrack}
              onUpdateSongUrl={handleUpdateSongReferenceUrl}
              onUpdateSongBeatOffset={handleUpdateSongBeatOffset}
              onUpdateSongBpm={handleUpdateSongBpm}
              songMixWithGroove={songMixWithGroove}
              onChangeSongMixWithGroove={setSongMixWithGroove}
              songMixClickEnabled={songMixClickEnabled}
              onChangeSongMixClickEnabled={setSongMixClickEnabled}
              onOpenStudio={() => navigateTab("studio")}
              onNotify={notify}
              activeSeconds={activeSeconds}
              onTickSecond={() => setActiveSeconds((s) => s + 1)}
              onResetSeconds={() => setActiveSeconds(0)}
              onLogPracticeMinutes={handleLogPracticeMinutes}
            />
          ) : null}

          {activeTab === "lessons" ? (
            <LessonsView
              lessons={lessons}
              completedSyllabusIds={completedSyllabusIds}
              onToggleSyllabus={(sessionId) =>
                setCompletedSyllabusIds((prev) =>
                  prev.includes(sessionId)
                    ? prev.filter((id) => id !== sessionId)
                    : [...prev, sessionId]
                )
              }
              onAddLessons={(newItems) =>
                setLessons((prev) => {
                  const existingKeys = new Set(prev.map((l) => `${l.source}:${l.videoId}`));
                  const uniqueNew = newItems.filter(
                    (it) => !existingKeys.has(`${it.source}:${it.videoId}`)
                  );
                  return [...prev, ...uniqueNew];
                })
              }
              onUpdateLesson={(updated) =>
                setLessons((prev) => prev.map((l) => (l.id === updated.id ? updated : l)))
              }
              onDeleteLesson={(lessonId) =>
                setLessons((prev) => prev.filter((l) => l.id !== lessonId))
              }
              onSwapLessons={(sourceId, targetId) =>
                setLessons((prev) => {
                  const sourceIdx = prev.findIndex((l) => l.id === sourceId);
                  const targetIdx = prev.findIndex((l) => l.id === targetId);
                  if (sourceIdx === -1 || targetIdx === -1 || sourceIdx === targetIdx) return prev;
                  const next = [...prev];
                  const tmp = next[sourceIdx];
                  next[sourceIdx] = next[targetIdx];
                  next[targetIdx] = tmp;
                  return next;
                })
              }
              onPracticeLesson={handlePracticeLesson}
              onNotify={(title, detail, tone = "success") => notify(title, detail, tone)}
            />
          ) : null}

          {activeTab === "grooves" ? (
            <GrooveLibraryView
              masteryMap={masteryMap}
              notationMode={notationMode}
              onChangeNotationMode={setNotationMode}
              onChangeMastery={(grooveId, next) =>
                setMasteryMap((prev) => ({ ...prev, [grooveId]: next }))
              }
              onSendToStudio={handleSendToStudio}
            />
          ) : null}

          {activeTab === "songs" ? (
            <SongsView
              songs={songs}
              onAddSong={(payload) => {
                const newSong: SongItem = {
                  ...payload,
                  id: `song-${Date.now()}`,
                  updatedAt: new Date().toISOString().slice(0, 10),
                };
                setSongs((prev) => [newSong, ...prev]);
                notify("Đã thêm bài hát mới", newSong.title, "success");
              }}
              onUpdateSong={(id, patch) => {
                setSongs((prev) =>
                  prev.map((s) => {
                    if (s.id !== id) return s;
                    const urlChanged =
                      patch.referenceUrl !== undefined && patch.referenceUrl !== s.referenceUrl;
                    return {
                      ...s,
                      ...patch,
                      beatOffsetSec: urlChanged ? undefined : s.beatOffsetSec,
                      updatedAt: new Date().toISOString().slice(0, 10),
                    };
                  })
                );
                setActiveSong((prev) => {
                  if (!prev || prev.id !== id) return prev;
                  const urlChanged =
                    patch.referenceUrl !== undefined && patch.referenceUrl !== prev.referenceUrl;
                  return {
                    ...prev,
                    title: patch.title ?? prev.title,
                    artist: patch.artist ?? prev.artist,
                    grooveId: patch.grooveId ?? prev.grooveId,
                    bpm: patch.bpm ?? prev.bpm,
                    keyNote: patch.keyNote ?? prev.keyNote,
                    structureNote: patch.structureNote ?? prev.structureNote,
                    referenceUrl: patch.referenceUrl ?? prev.referenceUrl,
                    beatOffsetSec: urlChanged ? undefined : prev.beatOffsetSec,
                  };
                });
                notify("Đã cập nhật bài hát", undefined, "success");
              }}
              onDeleteSong={(id) => {
                setSongs((prev) => prev.filter((s) => s.id !== id));
                setActiveSong((prev) => (prev?.id === id ? null : prev));
                notify("Đã xoá bài hát khỏi sổ tay");
              }}
              onPracticeSong={handlePracticeSong}
            />
          ) : null}

          {activeTab === "roadmap" ? (
            <RoadmapView
              masteryMap={masteryMap}
              songs={songs}
              completedTaskIds={completedTaskIds}
              onToggleTask={(taskId) =>
                setCompletedTaskIds((prev) =>
                  prev.includes(taskId)
                    ? prev.filter((id) => id !== taskId)
                    : [...prev, taskId]
                )
              }
              sessionLogs={sessionLogs}
              onDeleteSessionLog={(logId) => {
                setSessionLogs((prev) => prev.filter((l) => l.id !== logId));
                notify("Đã xoá mục nhật ký tập", undefined, "info");
              }}
              onOpenDrillInStudio={(grooveId, nextBpm, tier = "basic", launchOptions) =>
                handleSendToStudio(grooveId, tier, nextBpm, launchOptions)
              }
              onExportBackup={handleExportBackup}
              onImportBackup={handleImportBackup}
              onResetAllData={handleResetAllData}
            />
          ) : null}
        </main>
      </div>

      {/* Thanh điều hướng dưới cho Mobile (< lg) */}
      <nav
        aria-label="Điều hướng nhanh"
        className="fixed inset-x-0 bottom-0 z-40 grid h-16 grid-cols-6 border-t border-border-strong bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={`mob-${item.id}`}
              type="button"
              aria-current={isActive ? "page" : undefined}
              onClick={() => navigateTab(item.id)}
              className={cn(
                "flex h-full cursor-pointer flex-col items-center justify-center gap-1 px-0.5 text-xs whitespace-nowrap outline-hidden transition-colors",
                isActive ? "font-medium text-primary" : "text-muted"
              )}
            >
              <Icon className="size-5 shrink-0" aria-hidden="true" />
              <span>{item.mobileLabel}</span>
            </button>
          );
        })}
      </nav>

      <ToastBanner toast={toast} onDismiss={dismissToast} />
    </div>
  );
}

export default App;
