import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Circle,
  Disc3,
  Drum,
  ExternalLink,
  ListPlus,
  Loader2,
  Pencil,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  RotateCw,
  Search,
  Square,
  Trash2,
  Video,
  Volume2,
  X,
} from "lucide-react";
import { cajonAudio } from "../audio/cajonAudio";
import {
  CORO_SYLLABUS_SESSIONS,
  CORO_WARMUP_DRILLS,
  type CoroSyllabusSession,
} from "../data/curriculum";
import { GROOVE_PRESETS } from "../data/grooves";
import { useModalDialog } from "../hooks/useModalDialog";
import type { GrooveTierKey, StudioLaunchOptions, VideoLesson } from "../types/cajon";
import { matchesVietnameseQuery } from "../utils/text";
import {
  extractYouTubePlaylistId,
  fetchYouTubeVideoTitle,
  formatSecondsClock,
  getGoogleDrivePreviewUrl,
  getYouTubeThumbnailUrl,
  inferGrooveFromTitle,
  parseBulkLessonLines,
  parseVideoUrl,
} from "../utils/videoLessons";
import {
  extractYouTubePlaylistVideoIds,
  YouTubeLessonPlayer,
  type YouTubePlayerHandle,
} from "../components/YouTubeLessonPlayer";
import { Button, cn } from "../components/ui/Button";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import { HorizontalScrollRow } from "../components/ui/HorizontalScrollRow";
import { SegmentedControl } from "../components/ui/SegmentedControl";
import { SelectField } from "../components/ui/SelectField";
import { StatusBadge } from "../components/ui/StatusBadge";

interface LessonPrefillDraft {
  title: string;
  chapter: string;
  grooveId?: string;
  bpm?: number;
}

interface LessonsViewProps {
  lessons: VideoLesson[];
  completedSyllabusIds: string[];
  onToggleSyllabus: (sessionId: string) => void;
  onAddLessons: (newLessons: VideoLesson[]) => void;
  onUpdateLesson: (lesson: VideoLesson) => void;
  onDeleteLesson: (lessonId: string) => void;
  onSwapLessons: (sourceId: string, targetId: string) => void;
  onPracticeLesson: (
    grooveId: string,
    bpm: number,
    targetTab: "studio" | "virtual",
    tier?: GrooveTierKey,
    launchOptions?: StudioLaunchOptions
  ) => void;
  onNotify: (title: string, detail?: string, tone?: "success" | "info") => void;
}

type PlaybackSpeed = "0.5" | "0.75" | "1" | "1.25";

interface PreviewImportItem {
  id: string;
  selected: boolean;
  title: string;
  hasExplicitTitle: boolean;
  chapter: string;
  source: "youtube" | "gdrive";
  videoId: string;
  url: string;
  grooveId?: string;
  bpm?: number;
  alreadyExists: boolean;
}

type LessonsSubTab = "syllabus" | "videos";
type SyllabusPartFilter = "all" | CoroSyllabusSession["part"];

const SYLLABUS_PARTS: Array<{ id: SyllabusPartFilter; label: string }> = [
  { id: "all", label: "Tất cả (12 buổi)" },
  { id: "part-1", label: "HP1 · Nền tảng & Cổ tay" },
  { id: "part-2", label: "HP2 · Điệu 4/4 & Câu báo" },
  { id: "part-3", label: "HP3 · 6/8, 3/4 & Latin" },
  { id: "part-4", label: "HP4 · Đi Band thực chiến" },
];

export function LessonsView({
  lessons,
  completedSyllabusIds,
  onToggleSyllabus,
  onAddLessons,
  onUpdateLesson,
  onDeleteLesson,
  onSwapLessons,
  onPracticeLesson,
  onNotify,
}: LessonsViewProps) {
  const [subTab, setSubTab] = useState<LessonsSubTab>(() =>
    lessons.length > 0 ? "videos" : "syllabus"
  );
  const [syllabusPart, setSyllabusPart] = useState<SyllabusPartFilter>("all");
  const [expandedSyllabusId, setExpandedSyllabusId] = useState<string>(
    () => CORO_SYLLABUS_SESSIONS[0]?.id ?? ""
  );
  const [formPrefill, setFormPrefill] = useState<LessonPrefillDraft | null>(null);
  const [previewingSessionId, setPreviewingSessionId] = useState<string | null>(null);
  const syllabusPreviewTimerRef = useRef<number | null>(null);

  const stopSyllabusPreview = useCallback(() => {
    if (syllabusPreviewTimerRef.current !== null) {
      window.clearInterval(syllabusPreviewTimerRef.current);
      syllabusPreviewTimerRef.current = null;
    }
    cajonAudio.stopSustainedVoices();
    setPreviewingSessionId(null);
  }, []);

  useEffect(() => {
    return () => stopSyllabusPreview();
  }, [stopSyllabusPreview]);

  const toggleSyllabusPreview = useCallback(
    (session: CoroSyllabusSession) => {
      if (previewingSessionId === session.id) {
        stopSyllabusPreview();
        return;
      }
      stopSyllabusPreview();

      const warmupId = session.drill.launchOptions?.warmupDrillId;
      const warmup = warmupId ? CORO_WARMUP_DRILLS.find((d) => d.id === warmupId) : undefined;
      const groove = GROOVE_PRESETS.find((g) => g.id === session.drill.grooveId) ?? GROOVE_PRESETS[0];
      const steps = warmup ? warmup.steps : groove.tiers[session.drill.tier].steps;
      const ts = warmup ? "4/4" : groove.timeSignature;
      const previewBpm = session.drill.bpm;
      const stepDuration = ts === "6/8" ? 60 / (previewBpm * 6) : 60 / (previewBpm * 4);

      const ctx = cajonAudio.ensureContext();
      let stepIdx = 0;
      let nextTime = ctx.currentTime + 0.04;
      setPreviewingSessionId(session.id);

      syllabusPreviewTimerRef.current = window.setInterval(() => {
        if (nextTime < ctx.currentTime - 0.15) {
          nextTime = ctx.currentTime + 0.04;
        }
        while (nextTime < ctx.currentTime + 0.1) {
          const cell = steps[stepIdx];
          if (cell) {
            if (cell.bass > 0) cajonAudio.triggerBass(nextTime, cell.bass === 2 ? 1 : 0.78, 0.85);
            if (cell.snare > 0) cajonAudio.triggerSnare(nextTime, cell.snare === 2 ? 1 : 0.78, 0.85);
            if (cell.ghost > 0) cajonAudio.triggerGhost(nextTime, 0.85);
          }
          nextTime += stepDuration;
          stepIdx = (stepIdx + 1) % steps.length;
        }
      }, 25);
    },
    [previewingSessionId, stopSyllabusPreview]
  );

  const [selectedLessonId, setSelectedLessonId] = useState<string>(() => lessons[0]?.id ?? "");
  const [searchQuery, setSearchQuery] = useState("");
  const [chapterFilter, setChapterFilter] = useState<string>("all");

  // Điều khiển trình phát luyện nhạc cụ (Speed, A-B Loop, Clock)
  const playerRef = useRef<YouTubePlayerHandle>(null);
  const [speed, setSpeed] = useState<PlaybackSpeed>("1");
  const [currentSec, setCurrentSec] = useState(0);
  const [durationSec, setDurationSec] = useState(0);
  const [loopA, setLoopA] = useState<number | null>(null);
  const [loopB, setLoopB] = useState<number | null>(null);
  const [loopEnabled, setLoopEnabled] = useState(false);

  // Ghi chú mốc thời gian
  const [noteText, setNoteText] = useState("");

  // Modals
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingLesson, setEditingLesson] = useState<VideoLesson | null>(null);
  const [deletingLesson, setDeletingLesson] = useState<VideoLesson | null>(null);

  const chapters = useMemo(() => {
    const set = new Set<string>();
    lessons.forEach((l) => {
      if (l.chapter.trim()) set.add(l.chapter.trim());
    });
    return Array.from(set);
  }, [lessons]);

  // Tự trả bộ lọc chương về "Tất cả" nếu chương đang lọc không còn bài nào sau khi xoá/sửa
  useEffect(() => {
    if (chapterFilter !== "all" && !chapters.includes(chapterFilter)) {
      setChapterFilter("all");
    }
  }, [chapterFilter, chapters]);

  const filteredLessons = useMemo(() => {
    return lessons.filter((lesson) => {
      if (chapterFilter !== "all" && lesson.chapter !== chapterFilter) return false;
      if (!searchQuery.trim()) return true;
      const groove = lesson.grooveId
        ? GROOVE_PRESETS.find((g) => g.id === lesson.grooveId)
        : undefined;
      return matchesVietnameseQuery(
        `${lesson.title} ${lesson.chapter} ${groove?.name ?? ""} ${lesson.notes.map((n) => n.text).join(" ")}`,
        searchQuery
      );
    });
  }, [lessons, chapterFilter, searchQuery]);

  // Giữ bài đang chọn hợp lệ khi danh sách thay đổi (ưu tiên bài còn lại trong bộ lọc hiện tại)
  const activeLesson = useMemo(() => {
    if (lessons.length === 0) return null;
    return lessons.find((l) => l.id === selectedLessonId) ?? filteredLessons[0] ?? lessons[0];
  }, [lessons, selectedLessonId, filteredLessons]);

  useEffect(() => {
    if (activeLesson && activeLesson.id !== selectedLessonId) {
      setSelectedLessonId(activeLesson.id);
    }
  }, [activeLesson, selectedLessonId]);

  // Đặt lại A-B loop & đồng hồ khi chuyển sang video bài giảng khác hoặc đổi link video
  useEffect(() => {
    setLoopA(null);
    setLoopB(null);
    setLoopEnabled(false);
    setCurrentSec(activeLesson?.lastPositionSec ?? 0);
    setDurationSec(0);
    setNoteText("");
  }, [activeLesson?.id, activeLesson?.source, activeLesson?.videoId]);

  const completedCount = useMemo(
    () => lessons.filter((l) => l.completed).length,
    [lessons]
  );

  const lessonsRef = useRef(lessons);
  lessonsRef.current = lessons;

  const handlePersistPosition = useCallback(
    (targetVideoId: string, sec: number) => {
      const target = lessonsRef.current.find(
        (l) => l.source === "youtube" && l.videoId === targetVideoId
      );
      if (!target) return;
      if (Math.abs(target.lastPositionSec - sec) < 2) return;
      onUpdateLesson({ ...target, lastPositionSec: sec });
    },
    [onUpdateLesson]
  );

  const handleTimeUpdate = useCallback((curr: number, dur: number) => {
    setCurrentSec(curr);
    if (dur > 0) setDurationSec(dur);
  }, []);

  const handleSetLoopA = () => {
    const now = Math.floor(playerRef.current?.getCurrentTime() ?? currentSec);
    setLoopA(now);
    if (loopB !== null && loopB <= now + 1) {
      setLoopB(null);
      setLoopEnabled(false);
    }
  };

  const handleSetLoopB = () => {
    const now = Math.floor(playerRef.current?.getCurrentTime() ?? currentSec);
    const startA = loopA !== null && loopA < now ? loopA : Math.max(0, now - 6);
    if (now <= startA) {
      onNotify("Điểm B phải lớn hơn điểm A", "Tua thêm vài giây rồi bấm Đặt điểm B.", "info");
      return;
    }
    setLoopA(startA);
    setLoopB(now);
    setLoopEnabled(true);
    playerRef.current?.seekTo(startA, true);
    onNotify(
      `Đang lặp đoạn ${formatSecondsClock(startA)} – ${formatSecondsClock(now)}`,
      "Video sẽ tự lặp liên tục để bạn soi cổ tay và tập câu báo."
    );
  };

  const handleClearLoop = () => {
    setLoopA(null);
    setLoopB(null);
    setLoopEnabled(false);
  };

  const handleAddTimestampNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLesson || !noteText.trim()) return;
    const stamp = Math.floor(playerRef.current?.getCurrentTime() ?? currentSec);
    const nextNotes = [
      ...activeLesson.notes,
      {
        id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timeSec: stamp,
        text: noteText.trim(),
      },
    ].sort((a, b) => a.timeSec - b.timeSec);
    onUpdateLesson({ ...activeLesson, notes: nextNotes });
    setNoteText("");
    onNotify(`Đã lưu ghi chú ở ${formatSecondsClock(stamp)}`);
  };

  const handleDeleteNote = (noteId: string) => {
    if (!activeLesson) return;
    onUpdateLesson({
      ...activeLesson,
      notes: activeLesson.notes.filter((n) => n.id !== noteId),
    });
  };

  const activeGroove = activeLesson?.grooveId
    ? GROOVE_PRESETS.find((g) => g.id === activeLesson.grooveId)
    : undefined;

  const filteredSyllabus = useMemo(
    () =>
      syllabusPart === "all"
        ? CORO_SYLLABUS_SESSIONS
        : CORO_SYLLABUS_SESSIONS.filter((s) => s.part === syllabusPart),
    [syllabusPart]
  );

  // Tự dừng tiếng nghe thử giáo trình khi thu gọn thẻ, đổi lọc, mở modal hoặc chuyển sang kho video
  useEffect(() => {
    if (!previewingSessionId) return;
    if (
      subTab !== "syllabus" ||
      importModalOpen ||
      formModalOpen ||
      expandedSyllabusId !== previewingSessionId ||
      !filteredSyllabus.some((s) => s.id === previewingSessionId)
    ) {
      stopSyllabusPreview();
    }
  }, [
    previewingSessionId,
    subTab,
    importModalOpen,
    formModalOpen,
    expandedSyllabusId,
    filteredSyllabus,
    stopSyllabusPreview,
  ]);

  const findMatchingPersonalVideo = useCallback(
    (session: CoroSyllabusSession): VideoLesson | undefined => {
      const exactTitle = lessons.find(
        (l) =>
          matchesVietnameseQuery(l.title, `buoi ${session.sessionNumber}`) ||
          matchesVietnameseQuery(l.title, session.title.slice(0, 18))
      );
      if (exactTitle) return exactTitle;
      return lessons.find((l) => l.grooveId === session.drill.grooveId);
    },
    [lessons]
  );

  const activeProgressDone =
    subTab === "videos" ? completedCount : completedSyllabusIds.length;
  const activeProgressTotal =
    subTab === "videos" ? lessons.length : CORO_SYLLABUS_SESSIONS.length;

  return (
    <div className="space-y-4">
      {/* Thanh tổng quan giáo trình & nút nạp video cá nhân */}
      <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-balance text-foreground">
                Giáo trình Coro Cajon &amp; Kho Video cá nhân
              </h2>
              <StatusBadge
                tone={
                  activeProgressTotal > 0 && activeProgressDone === activeProgressTotal
                    ? "success"
                    : "neutral"
                }
                label={
                  subTab === "videos"
                    ? lessons.length > 0
                      ? `Video: ${completedCount}/${lessons.length} bài`
                      : "Chưa nạp video"
                    : `Giáo trình: ${completedSyllabusIds.length}/${CORO_SYLLABUS_SESSIONS.length} buổi`
                }
              />
            </div>
            <p className="mt-1 text-xs text-pretty text-muted">
              Học bài bản theo 12 buổi chuẩn Coro Cajon (nhạc lý chia phách, cổ tay, 13 điệu, đi Band) và gắn trực tiếp kho video YouTube Unlisted của riêng bạn.
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button
              variant="primary"
              icon={ListPlus}
              onClick={() => setImportModalOpen(true)}
            >
              Nhập Playlist / Link
            </Button>
            <Button
              variant="outline"
              icon={Plus}
              onClick={() => {
                setEditingLesson(null);
                setFormPrefill(null);
                setFormModalOpen(true);
              }}
            >
              Thêm 1 bài
            </Button>
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-3 border-t border-border pt-3.5 sm:flex-row sm:items-center sm:justify-between">
          <SegmentedControl<LessonsSubTab>
            ariaLabel="Chọn chế độ xem Bài giảng Coro"
            value={subTab}
            onChange={(next) => {
              stopSyllabusPreview();
              setSubTab(next);
            }}
            options={[
              {
                value: "syllabus",
                label: `Giáo trình chuẩn (${CORO_SYLLABUS_SESSIONS.length})`,
              },
              {
                value: "videos",
                label: `Video của bạn (${lessons.length})`,
              },
            ]}
          />

          {activeProgressTotal > 0 ? (
            <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:max-w-xs">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-background">
                <div
                  className="h-full rounded-full bg-primary transition-[width] duration-300"
                  style={{
                    width: `${Math.round((activeProgressDone / Math.max(1, activeProgressTotal)) * 100)}%`,
                  }}
                />
              </div>
              <span className="shrink-0 text-xs font-medium tabular-nums text-muted">
                {Math.round((activeProgressDone / Math.max(1, activeProgressTotal)) * 100)}%
              </span>
            </div>
          ) : null}
        </div>
      </section>

      {/* CHẾ ĐỘ 1: GIÁO TRÌNH CHUẨN 12 BUỔI CORO CAJON */}
      {subTab === "syllabus" ? (
        <div className="space-y-3">
          <HorizontalScrollRow>
            {SYLLABUS_PARTS.map((part) => {
              const isActive = syllabusPart === part.id;
              return (
                <button
                  key={part.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => {
                    setSyllabusPart(part.id);
                    const firstInPart =
                      part.id === "all"
                        ? CORO_SYLLABUS_SESSIONS[0]
                        : CORO_SYLLABUS_SESSIONS.find((s) => s.part === part.id);
                    if (firstInPart) setExpandedSyllabusId(firstInPart.id);
                  }}
                  className={cn(
                    "h-9 shrink-0 cursor-pointer rounded-full px-3.5 text-xs font-medium outline-hidden transition-colors sm:text-sm",
                    isActive
                      ? "bg-primary text-primary-foreground"
                      : "bg-foreground/5 text-foreground/75 hover:bg-foreground/10 hover:text-foreground"
                  )}
                >
                  {part.label}
                </button>
              );
            })}
          </HorizontalScrollRow>

          <div className="overflow-hidden rounded-2xl border border-border bg-surface divide-y divide-border">
            {filteredSyllabus.map((session) => {
              const isDone = completedSyllabusIds.includes(session.id);
              const isExpanded = expandedSyllabusId === session.id;
              const matchedVideo = findMatchingPersonalVideo(session);
              const panelId = `syl-panel-${session.id}`;

              return (
                <article key={session.id}>
                  <div className="flex items-center gap-2 px-4 py-3.5 sm:px-5">
                    <button
                      type="button"
                      aria-label={
                        isDone
                          ? `Bỏ đánh dấu hoàn thành Buổi ${session.sessionNumber}`
                          : `Đánh dấu hoàn thành Buổi ${session.sessionNumber}`
                      }
                      aria-pressed={isDone}
                      onClick={() => onToggleSyllabus(session.id)}
                      className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted outline-hidden transition-colors hover:bg-item-hover hover:text-primary"
                    >
                      {isDone ? (
                        <CheckCircle2 className="size-5 text-emerald-600" aria-hidden="true" />
                      ) : (
                        <Circle className="size-5" aria-hidden="true" />
                      )}
                    </button>

                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      aria-controls={panelId}
                      onClick={() =>
                        setExpandedSyllabusId((prev) => (prev === session.id ? "" : session.id))
                      }
                      className="group flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-3 text-left outline-hidden"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="shrink-0 rounded-md bg-primary-light px-2 py-0.5 font-mono text-xs font-semibold text-primary">
                            Buổi {session.sessionNumber}
                          </span>
                          <span className="text-xs text-pretty tabular-nums text-muted">
                            {session.partLabel} · {session.durationMin} phút
                          </span>
                        </div>
                        <h3
                          className={cn(
                            "mt-1 text-sm font-semibold text-pretty sm:text-base",
                            isDone ? "text-muted line-through" : "text-foreground"
                          )}
                        >
                          {session.title}
                        </h3>
                      </div>

                      <ChevronDown
                        className={cn(
                          "size-4 shrink-0 text-muted transition-transform duration-200 group-hover:text-foreground motion-reduce:transition-none",
                          isExpanded && "rotate-180"
                        )}
                        aria-hidden="true"
                      />
                    </button>
                  </div>

                  {/* Nội dung chi tiết buổi học trượt mượt (luật I30) */}
                  <div
                    id={panelId}
                    inert={!isExpanded}
                    className={cn(
                      "grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none",
                      isExpanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
                    )}
                  >
                    <div className="min-h-0 overflow-hidden">
                      <div className="space-y-3 px-4 pb-4 sm:px-5 sm:pl-14">
                        <p className="text-sm text-pretty text-foreground/85">{session.summary}</p>

                        <div className="rounded-xl bg-background p-3.5">
                          <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                            <BookOpen className="size-3.5 text-primary" aria-hidden="true" />
                            Kiến thức trọng tâm &amp; Cách tập
                          </p>
                          <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-foreground/85">
                            {session.theoryPoints.map((pt, idx) => (
                              <li key={idx} className="flex items-start gap-2">
                                <span
                                  className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary"
                                  aria-hidden="true"
                                />
                                <span className="text-pretty">{pt}</span>
                              </li>
                            ))}
                          </ul>
                        </div>

                        <p className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-pretty text-amber-900">
                          <span className="font-semibold">Lỗi hay gặp:</span>{" "}
                          {session.commonMistake}
                        </p>

                        <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2 xl:flex xl:flex-wrap xl:items-center">
                          <Button
                            variant="primary"
                            icon={Disc3}
                            className="h-9 min-h-9 rounded-lg px-3 py-1 text-xs"
                            onClick={() => {
                              stopSyllabusPreview();
                              onPracticeLesson(
                                session.drill.grooveId,
                                session.drill.bpm,
                                "studio",
                                session.drill.tier,
                                session.drill.launchOptions
                              );
                            }}
                          >
                            {session.drill.label}
                          </Button>
                          <Button
                            variant={previewingSessionId === session.id ? "secondary" : "outline"}
                            icon={previewingSessionId === session.id ? Square : Volume2}
                            className="h-9 min-h-9 rounded-lg px-3 py-1 text-xs"
                            onClick={() => toggleSyllabusPreview(session)}
                          >
                            {previewingSessionId === session.id ? "Dừng nghe" : "Nghe thử nhịp"}
                          </Button>
                          <Button
                            variant="outline"
                            icon={Drum}
                            className="h-9 min-h-9 rounded-lg px-3 py-1 text-xs"
                            onClick={() => {
                              stopSyllabusPreview();
                              onPracticeLesson(
                                session.drill.grooveId,
                                session.drill.bpm,
                                "virtual",
                                session.drill.tier
                              );
                            }}
                          >
                            Gõ trên Trống ảo
                          </Button>
                          {matchedVideo ? (
                            <Button
                              variant="outline"
                              icon={Play}
                              className="h-9 min-h-9 rounded-lg px-3 py-1 text-xs"
                              onClick={() => {
                                stopSyllabusPreview();
                                setSelectedLessonId(matchedVideo.id);
                                setSubTab("videos");
                              }}
                            >
                              Mở video của bạn
                            </Button>
                          ) : (
                            <Button
                              variant="outline"
                              icon={Video}
                              className="h-9 min-h-9 rounded-lg px-3 py-1 text-xs"
                              onClick={() => {
                                stopSyllabusPreview();
                                setEditingLesson(null);
                                setFormPrefill({
                                  title: `Buổi ${session.sessionNumber} - ${session.title}`,
                                  chapter: session.partLabel,
                                  grooveId: session.drill.grooveId,
                                  bpm: session.drill.bpm,
                                });
                                setFormModalOpen(true);
                              }}
                            >
                              Gắn video Coro
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      ) : lessons.length === 0 ? (
        <section className="rounded-2xl border border-border bg-surface p-6 sm:p-8">
          <div className="mx-auto max-w-2xl text-center">
            <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-primary-light text-primary">
              <Video className="size-6" aria-hidden="true" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-balance text-foreground">
              Kết nối kho bài giảng Coro Cajon từ YouTube Unlisted của bạn
            </h2>
            <p className="mt-1.5 text-sm text-pretty text-muted">
              Toàn bộ đường dẫn, mốc ghi chú và tiến độ học chỉ lưu cục bộ trên trình duyệt của bạn, không tải nặng máy và giữ riêng tư tuyệt đối.
            </p>

            <div className="mt-6 grid grid-cols-1 gap-3 text-left sm:grid-cols-3">
              <div className="rounded-xl border border-border bg-background p-3.5">
                <span className="text-xs font-semibold text-primary">Bước 1 · Unlisted</span>
                <p className="mt-1 text-xs text-pretty text-muted">
                  Đặt video ở chế độ Không công khai và bật Cho phép nhúng trên YouTube Studio.
                </p>
              </div>
              <div className="rounded-xl border border-border bg-background p-3.5">
                <span className="text-xs font-semibold text-primary">Bước 2 · Nhập Playlist</span>
                <p className="mt-1 text-xs text-pretty text-muted">
                  Dán 1 link Playlist hoặc nhiều dòng link, web tự quét tên bài và ghép điệu Coro.
                </p>
              </div>
              <div className="rounded-xl border border-border bg-background p-3.5">
                <span className="text-xs font-semibold text-primary">Bước 3 · Soi tay &amp; Lặp</span>
                <p className="mt-1 text-xs text-pretty text-muted">
                  Chạy chậm 0.5x, lặp đoạn A–B, lưu mốc giây và mở ngay Trống Coro ảo tập theo.
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
              <Button
                variant="primary"
                icon={ListPlus}
                onClick={() => setImportModalOpen(true)}
              >
                Nhập Playlist / Link YouTube ngay
              </Button>
              <Button
                variant="outline"
                icon={Plus}
                onClick={() => {
                  setEditingLesson(null);
                  setFormPrefill(null);
                  setFormModalOpen(true);
                }}
              >
                Thêm từng bài lẻ
              </Button>
            </div>
          </div>
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.42fr)_minmax(0,0.88fr)]">
          {/* Cột trái: Trình phát Video + Thanh công cụ luyện tập + Ghi chú mốc giây */}
          <div className="flex flex-col gap-4">
            {activeLesson ? (
              <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
                {/* Khung Video 16:9 */}
                {activeLesson.source === "youtube" ? (
                  <YouTubeLessonPlayer
                    ref={playerRef}
                    videoId={activeLesson.videoId}
                    initialPositionSec={activeLesson.lastPositionSec}
                    playbackRate={Number(speed)}
                    loopA={loopA}
                    loopB={loopB}
                    loopEnabled={loopEnabled}
                    onTimeUpdate={handleTimeUpdate}
                    onPersistPosition={handlePersistPosition}
                  />
                ) : (
                  <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-black">
                    <iframe
                      src={getGoogleDrivePreviewUrl(activeLesson.videoId)}
                      title={activeLesson.title}
                      allow="autoplay; fullscreen"
                      className="h-full w-full border-0"
                    />
                  </div>
                )}

                {/* Thanh điều khiển tốc độ & Lặp A-B (dành cho YouTube IFrame API) */}
                {activeLesson.source === "youtube" ? (
                  <div className="mt-3.5 flex flex-col gap-3 rounded-xl bg-background p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          variant="outline"
                          icon={RotateCcw}
                          onClick={() =>
                            playerRef.current?.seekTo(Math.max(0, currentSec - 5), true)
                          }
                          className="h-9 min-h-9 rounded-lg px-2.5 py-1 text-xs"
                        >
                          -5s
                        </Button>
                        <Button
                          variant="outline"
                          icon={RotateCw}
                          onClick={() => playerRef.current?.seekTo(currentSec + 5, true)}
                          className="h-9 min-h-9 rounded-lg px-2.5 py-1 text-xs"
                        >
                          +5s
                        </Button>
                        <span className="px-1.5 font-mono text-xs tabular-nums text-muted">
                          {formatSecondsClock(currentSec)}
                          {durationSec > 0 ? ` / ${formatSecondsClock(durationSec)}` : ""}
                        </span>
                      </div>

                      <SegmentedControl<PlaybackSpeed>
                        ariaLabel="Tốc độ phát bài giảng"
                        value={speed}
                        onChange={setSpeed}
                        options={[
                          { value: "0.5", label: "0.5x" },
                          { value: "0.75", label: "0.75x" },
                          { value: "1", label: "1x" },
                          { value: "1.25", label: "1.25x" },
                        ]}
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          variant={loopA !== null ? "secondary" : "outline"}
                          onClick={handleSetLoopA}
                          className="h-9 min-h-9 rounded-lg px-3 py-1 text-xs"
                        >
                          {loopA !== null ? `A: ${formatSecondsClock(loopA)}` : "Đặt điểm A"}
                        </Button>
                        <Button
                          variant={loopEnabled ? "primary" : "outline"}
                          icon={Repeat}
                          onClick={handleSetLoopB}
                          className="h-9 min-h-9 rounded-lg px-3 py-1 text-xs"
                        >
                          {loopB !== null ? `B: ${formatSecondsClock(loopB)}` : "Đặt điểm B & Lặp"}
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

                      {loopEnabled && loopA !== null && loopB !== null ? (
                        <StatusBadge
                          tone="success"
                          label={`Đang lặp ${formatSecondsClock(loopA)} – ${formatSecondsClock(loopB)}`}
                        />
                      ) : (
                        <span className="text-xs text-muted">
                          Khoanh đoạn A–B để lặp câu báo khó
                        </span>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="mt-3 rounded-xl bg-background px-3 py-2 text-xs text-muted">
                    Video đang phát qua Google Drive dự phòng. Chuyển link sang YouTube Unlisted để bật lặp đoạn A–B và tốc độ 0.5x–1.25x trực tiếp.
                  </p>
                )}

                {/* Thông tin bài giảng & Hành động liên kết Phòng tập / Trống ảo */}
                <div className="mt-4 flex flex-col gap-3 border-t border-border pt-4">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                        <span className="font-medium text-primary">{activeLesson.chapter}</span>
                        <span>·</span>
                        <span>
                          {activeLesson.source === "youtube" ? "YouTube Unlisted" : "Google Drive"}
                        </span>
                        {activeGroove ? (
                          <>
                            <span>·</span>
                            <span className="tabular-nums">
                              {activeGroove.shortName} · {activeLesson.bpm ?? activeGroove.defaultBpm} BPM
                            </span>
                          </>
                        ) : null}
                      </div>
                      <h3 className="mt-1 text-lg font-semibold text-balance text-foreground">
                        {activeLesson.title}
                      </h3>
                    </div>

                    <button
                      type="button"
                      aria-pressed={activeLesson.completed}
                      onClick={() => {
                        const nextDone = !activeLesson.completed;
                        onUpdateLesson({ ...activeLesson, completed: nextDone });
                        onNotify(
                          nextDone ? "Đã đánh dấu học xong bài" : "Đã chuyển về đang học",
                          activeLesson.title,
                          nextDone ? "success" : "info"
                        );
                      }}
                      className={cn(
                        "inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 text-xs font-medium outline-hidden transition-colors",
                        activeLesson.completed
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                          : "border-border-strong bg-surface text-foreground hover:bg-button-hover"
                      )}
                    >
                      {activeLesson.completed ? (
                        <Check className="size-4" aria-hidden="true" />
                      ) : (
                        <Circle className="size-4 text-muted" aria-hidden="true" />
                      )}
                      {activeLesson.completed ? "Đã học xong" : "Đánh dấu xong"}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="primary"
                      icon={Disc3}
                      onClick={() =>
                        onPracticeLesson(
                          activeGroove?.id ?? GROOVE_PRESETS[0].id,
                          activeLesson.bpm ?? activeGroove?.defaultBpm ?? 88,
                          "studio"
                        )
                      }
                    >
                      Tập nhịp bài này
                    </Button>
                    <Button
                      variant="outline"
                      icon={Drum}
                      onClick={() =>
                        onPracticeLesson(
                          activeGroove?.id ?? GROOVE_PRESETS[0].id,
                          activeLesson.bpm ?? activeGroove?.defaultBpm ?? 88,
                          "virtual"
                        )
                      }
                    >
                      Tập trên Trống Coro ảo
                    </Button>
                    <Button
                      variant="outline"
                      icon={Pencil}
                      onClick={() => {
                        setEditingLesson(activeLesson);
                        setFormModalOpen(true);
                      }}
                    >
                      Sửa bài
                    </Button>
                    <a
                      href={activeLesson.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border-strong bg-surface px-3.5 text-xs font-medium text-foreground outline-hidden transition-colors hover:bg-button-hover"
                    >
                      <ExternalLink className="size-3.5" aria-hidden="true" />
                      Mở link gốc
                    </a>
                  </div>
                </div>
              </section>
            ) : null}

            {/* Ghi chú theo mốc giây cho bài đang xem */}
            {activeLesson ? (
              <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
                <h3 className="text-base font-semibold text-foreground">
                  Mốc ghi chú kỹ thuật
                </h3>
                <p className="mt-0.5 text-xs text-pretty text-muted">
                  Lưu nhanh mốc giây có câu báo hay hoặc nhắc thế cổ tay; bấm vào mốc để nhảy thẳng tới đúng đoạn đó.
                </p>

                <form onSubmit={handleAddTimestampNote} className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    placeholder="Ví dụ: Đảo tay R-L-R-L câu báo vào điệp khúc..."
                    className="h-11 min-w-0 flex-1 rounded-xl border border-border-strong bg-surface px-3 text-base text-foreground outline-hidden transition-colors placeholder:text-muted focus:border-focus focus:ring-2 focus:ring-focus md:h-10 md:text-sm"
                  />
                  <Button
                    type="submit"
                    variant="outline"
                    icon={BookmarkPlus}
                    disabled={!noteText.trim()}
                    className="shrink-0"
                  >
                    {activeLesson.source === "youtube"
                      ? `Lưu ở ${formatSecondsClock(currentSec)}`
                      : "Lưu ghi chú"}
                  </Button>
                </form>

                {activeLesson.notes.length > 0 ? (
                  <ul className="mt-3 divide-y divide-border">
                    {activeLesson.notes.map((note) => (
                      <li
                        key={note.id}
                        className="flex items-center justify-between gap-3 py-2.5 first:pt-1 last:pb-0"
                      >
                        {activeLesson.source === "youtube" ? (
                          <button
                            type="button"
                            onClick={() => playerRef.current?.seekTo(note.timeSec, true)}
                            className="flex min-h-9 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-left outline-hidden transition-colors hover:bg-item-hover"
                          >
                            <span className="shrink-0 rounded-md bg-primary-light px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-primary">
                              {formatSecondsClock(note.timeSec)}
                            </span>
                            <span className="min-w-0 flex-1 text-sm text-foreground">
                              {note.text}
                            </span>
                          </button>
                        ) : (
                          <div className="flex min-w-0 flex-1 items-center gap-2.5 py-1">
                            <span className="size-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                            <span className="min-w-0 flex-1 text-sm text-foreground">
                              {note.text}
                            </span>
                          </div>
                        )}
                        <button
                          type="button"
                          aria-label={`Xoá ghi chú ở ${formatSecondsClock(note.timeSec)}`}
                          onClick={() => handleDeleteNote(note.id)}
                          className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted outline-hidden transition-colors hover:bg-rose-500/10 hover:text-rose-700"
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 text-xs text-muted">
                    Chưa có mốc ghi chú nào cho bài giảng này.
                  </p>
                )}
              </section>
            ) : null}
          </div>

          {/* Cột phải: Danh sách bài giảng & lọc theo chặng */}
          <aside className="flex flex-col rounded-2xl border border-border bg-surface p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-foreground">
                Danh sách bài giảng ({filteredLessons.length})
              </h3>
            </div>

            {/* Ô tìm kiếm */}
            <div className="relative mt-3">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm tên bài giảng, điệu trống..."
                className="h-11 w-full rounded-xl border border-border-strong bg-surface pr-9 pl-9 text-base text-foreground outline-hidden transition-colors placeholder:text-muted focus:border-focus focus:ring-2 focus:ring-focus md:h-10 md:text-sm [&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none"
              />
              {searchQuery ? (
                <button
                  type="button"
                  aria-label="Xoá từ khoá tìm bài giảng"
                  onClick={() => setSearchQuery("")}
                  className="absolute top-1/2 right-1.5 inline-flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted outline-hidden hover:bg-item-hover hover:text-foreground"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </div>

            {/* Lọc theo chương / chặng */}
            {chapters.length > 1 ? (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  aria-pressed={chapterFilter === "all"}
                  onClick={() => setChapterFilter("all")}
                  className={cn(
                    "h-8 cursor-pointer rounded-full px-3 text-xs font-medium outline-hidden transition-colors",
                    chapterFilter === "all"
                      ? "bg-primary text-primary-foreground"
                      : "bg-foreground/5 text-foreground/75 hover:bg-foreground/10 hover:text-foreground"
                  )}
                >
                  Tất cả
                </button>
                {chapters.map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    aria-pressed={chapterFilter === ch}
                    onClick={() => setChapterFilter(ch)}
                    className={cn(
                      "h-8 cursor-pointer rounded-full px-3 text-xs font-medium outline-hidden transition-colors",
                      chapterFilter === ch
                        ? "bg-primary text-primary-foreground"
                        : "bg-foreground/5 text-foreground/75 hover:bg-foreground/10 hover:text-foreground"
                    )}
                  >
                    {ch}
                  </button>
                ))}
              </div>
            ) : null}

            {/* Danh sách từng bài */}
            <div className="mt-3 max-h-[680px] space-y-2 overflow-y-auto pr-0.5">
              {filteredLessons.length === 0 ? (
                <div className="rounded-xl bg-background p-5 text-center text-xs text-muted">
                  Không tìm thấy bài giảng khớp từ khoá.
                </div>
              ) : (
                filteredLessons.map((lesson, idx) => {
                  const isActive = activeLesson?.id === lesson.id;
                  const prevVisible = idx > 0 ? filteredLessons[idx - 1] : null;
                  const nextVisible =
                    idx < filteredLessons.length - 1 ? filteredLessons[idx + 1] : null;
                  const linkedGroove = lesson.grooveId
                    ? GROOVE_PRESETS.find((g) => g.id === lesson.grooveId)
                    : undefined;

                  return (
                    <div
                      key={lesson.id}
                      className={cn(
                        "group rounded-xl border p-2.5 transition-colors",
                        isActive
                          ? "border-primary/40 bg-primary-light/60"
                          : "border-border bg-surface hover:bg-item-hover"
                      )}
                    >
                      <div className="flex items-start gap-2.5">
                        {/* Thumbnail hoặc icon bấm phát */}
                        <button
                          type="button"
                          onClick={() => setSelectedLessonId(lesson.id)}
                          aria-label={`Xem bài ${lesson.title}`}
                          className="relative h-14 w-24 shrink-0 cursor-pointer overflow-hidden rounded-lg bg-background outline-hidden"
                        >
                          {lesson.source === "youtube" ? (
                            <img
                              src={getYouTubeThumbnailUrl(lesson.videoId)}
                              alt=""
                              loading="lazy"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center bg-secondary text-foreground">
                              <Video className="size-5" aria-hidden="true" />
                            </div>
                          )}
                          <span className="absolute right-1 bottom-1 rounded bg-black/75 px-1 py-0.5 font-mono text-xs leading-none text-white tabular-nums">
                            #{idx + 1}
                          </span>
                          {isActive ? (
                            <span className="absolute inset-0 flex items-center justify-center bg-black/30 text-white">
                              <Play className="size-4 fill-current" aria-hidden="true" />
                            </span>
                          ) : null}
                        </button>

                        {/* Tiêu đề & metadata */}
                        <button
                          type="button"
                          onClick={() => setSelectedLessonId(lesson.id)}
                          className="flex min-h-11 min-w-0 flex-1 cursor-pointer flex-col justify-center text-left outline-hidden"
                        >
                          <p
                            className={cn(
                              "line-clamp-2 text-sm font-medium leading-snug",
                              isActive ? "text-primary" : "text-foreground"
                            )}
                          >
                            {lesson.title}
                          </p>
                          <p className="mt-1 text-xs text-pretty tabular-nums text-muted">
                            {[
                              lesson.chapter,
                              linkedGroove?.shortName,
                              lesson.notes.length > 0 ? `${lesson.notes.length} ghi chú` : null,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        </button>

                        {/* Nút hoàn thành */}
                        <button
                          type="button"
                          aria-label={
                            lesson.completed
                              ? `Bỏ đánh dấu đã học ${lesson.title}`
                              : `Đánh dấu đã học ${lesson.title}`
                          }
                          onClick={() =>
                            onUpdateLesson({ ...lesson, completed: !lesson.completed })
                          }
                          className={cn(
                            "inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg outline-hidden transition-colors",
                            lesson.completed
                              ? "text-emerald-700 hover:bg-emerald-50"
                              : "text-muted hover:bg-foreground/8 hover:text-foreground"
                          )}
                        >
                          {lesson.completed ? (
                            <CheckCircle2 className="size-4" aria-hidden="true" />
                          ) : (
                            <Circle className="size-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>

                      {/* Dải thao tác nhanh gọn cho bài đang chọn hoặc khi cần sắp xếp */}
                      <div className="mt-2 flex items-center justify-end gap-1 border-t border-border/70 pt-1.5">
                        <button
                          type="button"
                          disabled={!prevVisible}
                          aria-label={`Đưa bài ${lesson.title} lên trên`}
                          onClick={() => prevVisible && onSwapLessons(lesson.id, prevVisible.id)}
                          className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg text-muted outline-hidden transition-colors hover:bg-foreground/8 hover:text-foreground disabled:pointer-events-none disabled:opacity-35"
                        >
                          <ArrowUp className="size-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={!nextVisible}
                          aria-label={`Đưa bài ${lesson.title} xuống dưới`}
                          onClick={() => nextVisible && onSwapLessons(lesson.id, nextVisible.id)}
                          className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg text-muted outline-hidden transition-colors hover:bg-foreground/8 hover:text-foreground disabled:pointer-events-none disabled:opacity-35"
                        >
                          <ArrowDown className="size-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Sửa bài ${lesson.title}`}
                          onClick={() => {
                            setEditingLesson(lesson);
                            setFormModalOpen(true);
                          }}
                          className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg text-muted outline-hidden transition-colors hover:bg-foreground/8 hover:text-foreground"
                        >
                          <Pencil className="size-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Xoá bài ${lesson.title}`}
                          onClick={() => setDeletingLesson(lesson)}
                          className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg text-muted outline-hidden transition-colors hover:bg-rose-500/10 hover:text-rose-700"
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Modal nhập hàng loạt từ Playlist YouTube hoặc danh sách link */}
      <LessonImportModal
        open={importModalOpen}
        existingKeys={new Set(lessons.map((l) => `${l.source}:${l.videoId}`))}
        onClose={() => setImportModalOpen(false)}
        onConfirmImport={(imported) => {
          onAddLessons(imported);
          if (imported.length > 0) {
            if (!activeLesson) setSelectedLessonId(imported[0].id);
            setSubTab("videos");
          }
          setImportModalOpen(false);
          onNotify(
            `Đã thêm ${imported.length} bài giảng vào giáo trình`,
            "Mọi dữ liệu được lưu riêng cục bộ trên trình duyệt của bạn."
          );
        }}
      />

      {/* Modal thêm / sửa 1 bài giảng */}
      <LessonFormModal
        open={formModalOpen}
        initialLesson={editingLesson}
        prefillDraft={formPrefill}
        existingKeys={
          new Set(
            lessons
              .filter((l) => l.id !== editingLesson?.id)
              .map((l) => `${l.source}:${l.videoId}`)
          )
        }
        onClose={() => {
          setFormModalOpen(false);
          setEditingLesson(null);
          setFormPrefill(null);
        }}
        onSave={(saved) => {
          if (editingLesson) {
            onUpdateLesson(saved);
            onNotify("Đã cập nhật bài giảng", saved.title);
          } else {
            onAddLessons([saved]);
            setSelectedLessonId(saved.id);
            setSubTab("videos");
            onNotify("Đã thêm bài giảng mới", saved.title);
          }
          setFormModalOpen(false);
          setEditingLesson(null);
          setFormPrefill(null);
        }}
      />

      {/* Hộp xác nhận xoá bài giảng */}
      <ConfirmDialog
        open={Boolean(deletingLesson)}
        title="Xoá bài giảng khỏi giáo trình?"
        subjectName={deletingLesson?.title ?? ""}
        description="và toàn bộ mốc ghi chú của bài này sẽ bị xoá khỏi web (video gốc trên YouTube không bị ảnh hưởng)."
        confirmLabel="Xoá bài giảng"
        onCancel={() => setDeletingLesson(null)}
        onConfirm={() => {
          if (deletingLesson) {
            onDeleteLesson(deletingLesson.id);
            onNotify("Đã xoá bài giảng", deletingLesson.title, "info");
          }
          setDeletingLesson(null);
        }}
      />
    </div>
  );
}

/* =========================================================================
 * MODAL 1: NHẬP HÀNG LOẠT TỪ PLAYLIST YOUTUBE HOẶC DANH SÁCH LINK
 * ========================================================================= */
function LessonImportModal({
  open,
  existingKeys,
  onClose,
  onConfirmImport,
}: {
  open: boolean;
  existingKeys: Set<string>;
  onClose: () => void;
  onConfirmImport: (lessons: VideoLesson[]) => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const playlistInputRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<"playlist" | "bulk">("playlist");
  const [playlistInput, setPlaylistInput] = useState("");
  const [bulkInput, setBulkInput] = useState("");
  const [chapterInput, setChapterInput] = useState("Giáo trình Coro Cajon");
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState("");
  const [previewItems, setPreviewItems] = useState<PreviewImportItem[]>([]);

  useModalDialog({ open, dialogRef, initialFocusRef: playlistInputRef, onClose });

  useEffect(() => {
    if (!open) {
      setScanError("");
      setIsScanning(false);
      setPreviewItems([]);
    }
  }, [open]);

  if (!open) return null;

  const hydrateTitlesWithConcurrency = async (items: PreviewImportItem[]) => {
    const out = [...items];
    const batchSize = 5;
    for (let i = 0; i < out.length; i += batchSize) {
      const slice = out.slice(i, i + batchSize);
      await Promise.all(
        slice.map(async (item, offset) => {
          if (item.source !== "youtube" || item.hasExplicitTitle) return;
          const fetched = await fetchYouTubeVideoTitle(item.videoId);
          if (fetched) {
            const inferred = inferGrooveFromTitle(fetched);
            out[i + offset] = {
              ...item,
              title: fetched,
              grooveId: item.grooveId ?? inferred?.grooveId,
              bpm: item.bpm ?? inferred?.bpm,
            };
          }
        })
      );
    }
    return out;
  };

  const handleScanPlaylist = async () => {
    setScanError("");
    const playlistId = extractYouTubePlaylistId(playlistInput);
    if (!playlistId) {
      setScanError(
        "Link chưa chứa mã Playlist (list=PL...). Hãy dán link Danh sách phát YouTube ở chế độ Không công khai (Unlisted)."
      );
      return;
    }

    setIsScanning(true);
    try {
      const videoIds = await extractYouTubePlaylistVideoIds(playlistId);
      if (videoIds.length === 0) {
        setScanError("Playlist không có video nào khả dụng hoặc đang để chế độ Riêng tư.");
        return;
      }

      const chapterClean = chapterInput.trim() || "Giáo trình Coro Cajon";
      const baseItems: PreviewImportItem[] = videoIds.map((vid, idx) => {
        const dup = existingKeys.has(`youtube:${vid}`);
        return {
          id: `imp-pl-${vid}-${idx}`,
          selected: !dup,
          title: `Bài giảng ${idx + 1}`,
          hasExplicitTitle: false,
          chapter: chapterClean,
          source: "youtube",
          videoId: vid,
          url: `https://www.youtube.com/watch?v=${vid}`,
          alreadyExists: dup,
        };
      });

      const hydrated = await hydrateTitlesWithConcurrency(baseItems);
      setPreviewItems(hydrated);
    } catch (err: unknown) {
      setScanError(
        err instanceof Error
          ? err.message
          : "Không quét được Playlist. Bạn có thể chuyển sang tab 'Dán nhiều link' để dán từng link bài."
      );
    } finally {
      setIsScanning(false);
    }
  };

  const handleScanBulk = async () => {
    setScanError("");
    const parsed = parseBulkLessonLines(bulkInput, chapterInput);

    if (parsed.items.length === 0 && parsed.playlistIds.length > 0) {
      setPlaylistInput(`https://www.youtube.com/playlist?list=${parsed.playlistIds[0]}`);
      setMode("playlist");
      setScanError("Phát hiện link Playlist: bấm 'Quét danh sách bài' để lấy toàn bộ video.");
      return;
    }

    if (parsed.items.length === 0) {
      setScanError(
        parsed.invalidLines[0]
          ? `Dòng ${parsed.invalidLines[0].lineNumber}: ${parsed.invalidLines[0].reason}`
          : "Chưa có đường dẫn YouTube hoặc Google Drive hợp lệ nào."
      );
      return;
    }

    setIsScanning(true);
    try {
      const baseItems: PreviewImportItem[] = parsed.items.map((item, idx) => {
        const dup = existingKeys.has(`${item.source}:${item.videoId}`);
        return {
          id: `imp-bk-${item.videoId}-${idx}`,
          selected: !dup,
          title: item.title,
          hasExplicitTitle: item.hasExplicitTitle,
          chapter: item.chapter,
          source: item.source,
          videoId: item.videoId,
          url: item.url,
          grooveId: item.grooveId,
          bpm: item.bpm,
          alreadyExists: dup,
        };
      });

      const hydrated = await hydrateTitlesWithConcurrency(baseItems);
      setPreviewItems(hydrated);
      if (parsed.invalidLines.length > 0) {
        setScanError(
          `Bỏ qua ${parsed.invalidLines.length} dòng không hợp lệ (ví dụ dòng ${parsed.invalidLines[0].lineNumber}).`
        );
      }
    } finally {
      setIsScanning(false);
    }
  };

  const selectedCount = previewItems.filter((i) => i.selected).length;

  const handleConfirm = () => {
    const today = new Date().toISOString().slice(0, 10);
    const chosen: VideoLesson[] = previewItems
      .filter((i) => i.selected)
      .map((item, idx) => ({
        id: `lesson-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        title: item.title.trim() || `Bài giảng ${idx + 1}`,
        chapter: item.chapter.trim() || "Giáo trình Coro Cajon",
        source: item.source,
        videoId: item.videoId,
        url: item.url,
        grooveId: item.grooveId,
        bpm: item.bpm,
        completed: false,
        lastPositionSec: 0,
        notes: [],
        createdAt: today,
      }));
    if (chosen.length === 0) return;
    setPreviewItems([]);
    setPlaylistInput("");
    setBulkInput("");
    onConfirmImport(chosen);
  };

  return createPortal(
    <div className="fixed inset-0 z-90 flex items-center justify-center bg-black/30 p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="lesson-import-title"
        className="flex max-h-[88vh] w-full max-w-2xl flex-col rounded-2xl border border-border bg-surface shadow-modal"
      >
        <div className="flex items-start justify-between gap-4 border-b border-border p-5">
          <div>
            <h2 id="lesson-import-title" className="text-lg font-semibold text-foreground">
              Nhập bài giảng từ YouTube / Playlist
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              Hỗ trợ Playlist YouTube Không công khai (Unlisted) hoặc dán nhiều link từng bài.
            </p>
          </div>
          <button
            type="button"
            aria-label="Đóng hộp nhập bài giảng"
            onClick={onClose}
            className="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg text-muted outline-hidden hover:bg-item-hover hover:text-foreground"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SegmentedControl<"playlist" | "bulk">
              ariaLabel="Chọn kiểu nhập bài giảng"
              value={mode}
              onChange={(next) => {
                setMode(next);
                setScanError("");
              }}
              options={[
                { value: "playlist", label: "Playlist YouTube" },
                { value: "bulk", label: "Dán nhiều link" },
              ]}
            />

            <div className="flex min-w-0 flex-1 items-center gap-2 sm:max-w-xs">
              <label htmlFor="imp-chapter" className="w-fit shrink-0 cursor-pointer text-xs font-medium text-foreground">
                Chương:
              </label>
              <input
                id="imp-chapter"
                type="text"
                value={chapterInput}
                onChange={(e) => setChapterInput(e.target.value)}
                placeholder="Ví dụ: Chặng 1 · Cơ bản"
                className="h-10 min-w-0 flex-1 rounded-xl border border-border-strong bg-surface px-3 text-base text-foreground outline-hidden focus:border-focus focus:ring-2 focus:ring-focus md:h-9 md:text-xs"
              />
            </div>
          </div>

          {mode === "playlist" ? (
            <div className="space-y-2.5">
              <label htmlFor="imp-playlist-url" className="block w-fit cursor-pointer text-sm font-medium text-foreground">
                Đường dẫn Playlist YouTube (Unlisted / Public)
              </label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  ref={playlistInputRef}
                  id="imp-playlist-url"
                  type="text"
                  inputMode="url"
                  value={playlistInput}
                  onChange={(e) => setPlaylistInput(e.target.value)}
                  placeholder="https://www.youtube.com/playlist?list=PL..."
                  className="h-11 min-w-0 flex-1 rounded-xl border border-border-strong bg-surface px-3 text-base text-foreground outline-hidden placeholder:text-muted focus:border-focus focus:ring-2 focus:ring-focus md:h-10 md:text-sm"
                />
                <Button
                  variant="primary"
                  onClick={handleScanPlaylist}
                  disabled={isScanning || !playlistInput.trim()}
                >
                  {isScanning ? (
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      Đang quét...
                    </>
                  ) : (
                    "Quét danh sách bài"
                  )}
                </Button>
              </div>
              <p className="text-xs text-muted">
                Web sẽ tự đọc toàn bộ video trong Playlist, lấy tiêu đề thật từ YouTube và ghép sẵn điệu Coro (Pop, Ballad, Bolero, Slow Rock...).
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              <label htmlFor="imp-bulk-text" className="block w-fit cursor-pointer text-sm font-medium text-foreground">
                Dán danh sách link (mỗi dòng 1 bài, có thể kèm tên dạng <code className="font-mono text-xs">Tên bài | link</code>)
              </label>
              <textarea
                id="imp-bulk-text"
                rows={5}
                value={bulkInput}
                onChange={(e) => setBulkInput(e.target.value)}
                placeholder={"Bài 1 - Tư thế & Pop cơ bản | https://youtu.be/...\nhttps://www.youtube.com/watch?v=...\nhttps://drive.google.com/file/d/.../view"}
                className="w-full rounded-xl border border-border-strong bg-surface p-3 font-mono text-base text-foreground outline-hidden placeholder:text-muted focus:border-focus focus:ring-2 focus:ring-focus md:text-xs"
              />
              <div className="flex justify-end">
                <Button
                  variant="primary"
                  onClick={handleScanBulk}
                  disabled={isScanning || !bulkInput.trim()}
                >
                  {isScanning ? (
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      Đang lấy tiêu đề...
                    </>
                  ) : (
                    "Kiểm tra & lấy tên bài"
                  )}
                </Button>
              </div>
            </div>
          )}

          {scanError ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {scanError}
            </div>
          ) : null}

          {/* Danh sách xem trước bài học quét được */}
          {previewItems.length > 0 ? (
            <div className="space-y-2 border-t border-border pt-4">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-foreground">
                  Tìm thấy {previewItems.length} bài (đang chọn {selectedCount})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const allChecked = selectedCount === previewItems.length;
                    setPreviewItems((prev) => prev.map((it) => ({ ...it, selected: !allChecked })));
                  }}
                  className="cursor-pointer font-medium text-primary outline-hidden hover:underline"
                >
                  {selectedCount === previewItems.length ? "Bỏ chọn hết" : "Chọn tất cả"}
                </button>
              </div>

              <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
                {previewItems.map((item) => {
                  const g = item.grooveId
                    ? GROOVE_PRESETS.find((p) => p.id === item.grooveId)
                    : undefined;
                  return (
                    <label
                      key={item.id}
                      className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-border bg-background p-2.5"
                    >
                      <span className="relative inline-flex shrink-0">
                        <input
                          type="checkbox"
                          checked={item.selected}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setPreviewItems((prev) =>
                              prev.map((it) => (it.id === item.id ? { ...it, selected: checked } : it))
                            );
                          }}
                          className="peer size-5 cursor-pointer appearance-none rounded-md border-[1.5px] border-border-strong bg-surface outline-hidden transition-colors not-checked:hover:border-foreground checked:border-primary checked:bg-primary"
                        />
                        <Check
                          className="pointer-events-none absolute inset-0 m-auto size-3.5 stroke-[3] text-primary-foreground opacity-0 peer-checked:opacity-100"
                          aria-hidden="true"
                        />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-foreground">{item.title}</p>
                        <p className="text-xs text-muted">
                          {item.source === "youtube" ? "YouTube" : "Google Drive"}
                          {g ? ` · Ghép sẵn điệu ${g.shortName} (${g.defaultBpm} BPM)` : ""}
                          {item.alreadyExists ? " · Đã có trong danh sách" : ""}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-border p-5 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>
            Huỷ
          </Button>
          <Button variant="primary" disabled={selectedCount === 0} onClick={handleConfirm}>
            Thêm {selectedCount > 0 ? `${selectedCount} bài` : ""} vào giáo trình
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
}

/* =========================================================================
 * MODAL 2: THÊM HOẶC SỬA 1 BÀI GIẢNG
 * ========================================================================= */
function LessonFormModal({
  open,
  initialLesson,
  prefillDraft,
  existingKeys,
  onClose,
  onSave,
}: {
  open: boolean;
  initialLesson: VideoLesson | null;
  prefillDraft: LessonPrefillDraft | null;
  existingKeys: Set<string>;
  onClose: () => void;
  onSave: (lesson: VideoLesson) => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const urlInputRef = useRef<HTMLInputElement>(null);
  const [urlInput, setUrlInput] = useState("");
  const [titleInput, setTitleInput] = useState("");
  const [chapterInput, setChapterInput] = useState("Giáo trình Coro Cajon");
  const [grooveId, setGrooveId] = useState<string>("");
  const [bpmInput, setBpmInput] = useState<string>("88");
  const [fetchingTitle, setFetchingTitle] = useState(false);
  const [fetchHint, setFetchHint] = useState("");
  const [errors, setErrors] = useState<{ url?: string; title?: string; bpm?: string }>({});

  useModalDialog({ open, dialogRef, initialFocusRef: urlInputRef, onClose });

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setFetchHint("");
    if (initialLesson) {
      setUrlInput(initialLesson.url);
      setTitleInput(initialLesson.title);
      setChapterInput(initialLesson.chapter);
      setGrooveId(initialLesson.grooveId ?? "");
      setBpmInput(String(initialLesson.bpm ?? 88));
    } else if (prefillDraft) {
      setUrlInput("");
      setTitleInput(prefillDraft.title);
      setChapterInput(prefillDraft.chapter);
      setGrooveId(prefillDraft.grooveId ?? "");
      setBpmInput(String(prefillDraft.bpm ?? 88));
    } else {
      setUrlInput("");
      setTitleInput("");
      setChapterInput("Giáo trình Coro Cajon");
      setGrooveId("");
      setBpmInput("88");
    }
  }, [open, initialLesson, prefillDraft]);

  const grooveOptions = useMemo(
    () => [
      { value: "", label: "Chưa gắn điệu cụ thể" },
      ...GROOVE_PRESETS.map((g) => ({
        value: g.id,
        label: g.name,
        hint: `${g.timeSignature} · ${g.defaultBpm} BPM`,
      })),
    ],
    []
  );

  if (!open) return null;

  const handleAutoFetchTitle = async () => {
    const parsed = parseVideoUrl(urlInput);
    if (!parsed.ok || "playlistOnly" in parsed || parsed.source !== "youtube") {
      setErrors((prev) => ({
        ...prev,
        url: "Dán link 1 video YouTube hợp lệ để tự lấy tiêu đề.",
      }));
      return;
    }
    setFetchHint("");
    setFetchingTitle(true);
    try {
      const title = await fetchYouTubeVideoTitle(parsed.videoId);
      if (title) {
        setTitleInput(title);
        setErrors((p) => ({ ...p, title: undefined }));
        const inferred = inferGrooveFromTitle(title);
        if (inferred && !grooveId) {
          setGrooveId(inferred.grooveId);
          setBpmInput(String(inferred.bpm));
        }
      } else {
        setFetchHint(
          "Không đọc được tiêu đề tự động (video có thể đang Riêng tư hoặc ngoại tuyến). Hãy nhập tên bài ở ô bên dưới."
        );
      }
    } finally {
      setFetchingTitle(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: { url?: string; title?: string; bpm?: string } = {};
    const parsed = parseVideoUrl(urlInput);
    if (!parsed.ok) {
      nextErrors.url = parsed.error;
    } else if ("playlistOnly" in parsed) {
      nextErrors.url = "Đây là link Playlist. Hãy dùng nút 'Nhập Playlist / Link' để quét cả danh sách.";
    } else if (existingKeys.has(`${parsed.source}:${parsed.videoId}`)) {
      nextErrors.url = "Video này đã có trong danh sách bài giảng của bạn.";
    }

    const cleanTitle = titleInput.trim();
    if (!cleanTitle) {
      nextErrors.title = "Nhập tiêu đề bài giảng.";
    }

    const hasBpmInput = bpmInput.trim() !== "";
    const numBpm = Number(bpmInput);
    if ((grooveId || hasBpmInput) && (!Number.isFinite(numBpm) || numBpm < 40 || numBpm > 180)) {
      nextErrors.bpm = "BPM hợp lệ từ 40 đến 180.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    if (!parsed.ok || "playlistOnly" in parsed) return;

    const videoChanged = Boolean(
      initialLesson &&
        (initialLesson.videoId !== parsed.videoId || initialLesson.source !== parsed.source)
    );
    const today = new Date().toISOString().slice(0, 10);
    onSave({
      id: initialLesson?.id ?? `lesson-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: cleanTitle,
      chapter: chapterInput.trim() || "Giáo trình Coro Cajon",
      source: parsed.source,
      videoId: parsed.videoId,
      url: parsed.canonicalUrl,
      grooveId: grooveId || undefined,
      bpm: hasBpmInput ? Math.round(numBpm) : undefined,
      completed: initialLesson?.completed ?? false,
      lastPositionSec: videoChanged ? 0 : (initialLesson?.lastPositionSec ?? 0),
      notes: initialLesson?.notes ?? [],
      createdAt: initialLesson?.createdAt ?? today,
    });
  };

  return createPortal(
    <div className="fixed inset-0 z-90 flex items-center justify-center bg-black/30 p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="lesson-form-title"
        className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-surface p-6 shadow-modal"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 id="lesson-form-title" className="text-lg font-semibold text-foreground">
            {initialLesson ? "Sửa thông tin bài giảng" : "Thêm 1 bài giảng Coro"}
          </h2>
          <button
            type="button"
            aria-label="Đóng hộp thêm bài giảng"
            onClick={onClose}
            className="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg text-muted outline-hidden hover:bg-item-hover hover:text-foreground"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="lf-url" className="block w-fit cursor-pointer text-sm font-medium text-foreground">
              Link video (YouTube Unlisted hoặc Google Drive)
            </label>
            <div className="flex gap-2">
              <input
                ref={urlInputRef}
                id="lf-url"
                type="text"
                inputMode="url"
                value={urlInput}
                onChange={(e) => {
                  setUrlInput(e.target.value);
                  setFetchHint("");
                  setErrors((p) => ({ ...p, url: undefined }));
                }}
                placeholder="https://youtu.be/... hoặc https://www.youtube.com/watch?v=..."
                className={cn(
                  "h-11 min-w-0 flex-1 rounded-xl border bg-surface px-3 text-base text-foreground outline-hidden placeholder:text-muted md:h-10 md:text-sm",
                  errors.url
                    ? "border-red-500 focus:ring-2 focus:ring-red-500/10"
                    : "border-border-strong focus:border-focus focus:ring-2 focus:ring-focus"
                )}
              />
              <Button
                type="button"
                variant="outline"
                disabled={fetchingTitle || !urlInput.trim()}
                onClick={handleAutoFetchTitle}
                className="shrink-0 px-3 text-xs"
              >
                {fetchingTitle ? "Đang lấy..." : "Lấy tên YT"}
              </Button>
            </div>
            {errors.url ? <p className="text-xs text-rose-700">{errors.url}</p> : null}
            {!errors.url && fetchHint ? (
              <p className="text-xs text-pretty text-muted">{fetchHint}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="lf-title" className="block w-fit cursor-pointer text-sm font-medium text-foreground">
              Tên bài giảng
            </label>
            <input
              id="lf-title"
              type="text"
              value={titleInput}
              onChange={(e) => {
                setTitleInput(e.target.value);
                setErrors((p) => ({ ...p, title: undefined }));
              }}
              placeholder="Ví dụ: Buổi 2 – Điệu Pop & Biến thể Ghost Note"
              className={cn(
                "h-11 w-full rounded-xl border bg-surface px-3 text-base text-foreground outline-hidden placeholder:text-muted md:h-10 md:text-sm",
                errors.title
                  ? "border-red-500 focus:ring-2 focus:ring-red-500/10"
                  : "border-border-strong focus:border-focus focus:ring-2 focus:ring-focus"
              )}
            />
            {errors.title ? <p className="text-xs text-rose-700">{errors.title}</p> : null}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="lf-chapter" className="block w-fit cursor-pointer text-sm font-medium text-foreground">
              Chương / Nhóm bài
            </label>
            <input
              id="lf-chapter"
              type="text"
              value={chapterInput}
              onChange={(e) => setChapterInput(e.target.value)}
              placeholder="Ví dụ: Chặng 1 · Nền tảng Coro"
              className="h-11 w-full rounded-xl border border-border-strong bg-surface px-3 text-base text-foreground outline-hidden placeholder:text-muted focus:border-focus focus:ring-2 focus:ring-focus md:h-10 md:text-sm"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_112px]">
            <SelectField
              label="Gắn điệu Coro để nhảy sang tập nhanh"
              value={grooveId}
              options={grooveOptions}
              searchable
              searchPlaceholder="Tìm điệu trống"
              onChange={(val) => {
                setGrooveId(val);
                const g = GROOVE_PRESETS.find((item) => item.id === val);
                if (g) setBpmInput(String(g.defaultBpm));
              }}
            />

            <div className="space-y-1.5">
              <label htmlFor="lf-bpm" className="block w-fit cursor-pointer text-sm font-medium text-foreground">
                BPM
              </label>
              <input
                id="lf-bpm"
                type="number"
                min={40}
                max={180}
                value={bpmInput}
                onChange={(e) => {
                  setBpmInput(e.target.value);
                  setErrors((p) => ({ ...p, bpm: undefined }));
                }}
                className={cn(
                  "h-11 w-full rounded-xl border bg-surface px-3 text-base tabular-nums text-foreground outline-hidden md:h-10 md:text-sm",
                  errors.bpm
                    ? "border-red-500 focus:ring-2 focus:ring-red-500/10"
                    : "border-border-strong focus:border-focus focus:ring-2 focus:ring-focus"
                )}
              />
              {errors.bpm ? <p className="text-xs text-rose-700">{errors.bpm}</p> : null}
            </div>
          </div>

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="secondary" onClick={onClose}>
              Huỷ
            </Button>
            <Button type="submit" variant="primary">
              {initialLesson ? "Lưu thay đổi" : "Thêm bài giảng"}
            </Button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
