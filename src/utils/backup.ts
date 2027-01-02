import { CORO_SYLLABUS_SESSIONS } from "../data/curriculum.ts";
import { GROOVE_PRESETS } from "../data/grooves.ts";
import { ROADMAP_STAGES } from "../data/roadmap.ts";
import type {
  GrooveMastery,
  GrooveTierKey,
  LessonTimestampNote,
  NotationMode,
  PracticeSessionLog,
  SongItem,
  VideoLesson,
  VideoLessonSource,
} from "../types/cajon.ts";
import { normalizeAndValidateUrl } from "./text.ts";

export type AppTabId = "studio" | "virtual" | "lessons" | "grooves" | "songs" | "roadmap";

export interface SanitizedBackupData {
  masteryMap?: Record<string, GrooveMastery>;
  songs?: SongItem[];
  lessons?: VideoLesson[];
  completedTaskIds?: string[];
  completedSyllabusIds?: string[];
  sessionLogs?: PracticeSessionLog[];
}

export type ParseBackupResult =
  | { ok: true; data: SanitizedBackupData }
  | { ok: false; error: string };

const VALID_GROOVE_IDS = new Set(GROOVE_PRESETS.map((g) => g.id));
const VALID_TASK_IDS = new Set(ROADMAP_STAGES.flatMap((stage) => stage.tasks.map((t) => t.id)));
const VALID_SYLLABUS_IDS = new Set(CORO_SYLLABUS_SESSIONS.map((s) => s.id));

export function sanitizeTabId(raw: unknown, fallback: AppTabId = "studio"): AppTabId {
  return raw === "studio" ||
    raw === "virtual" ||
    raw === "lessons" ||
    raw === "grooves" ||
    raw === "songs" ||
    raw === "roadmap"
    ? raw
    : fallback;
}

export function sanitizeGrooveId(raw: unknown, fallback: string = GROOVE_PRESETS[0].id): string {
  return typeof raw === "string" && VALID_GROOVE_IDS.has(raw) ? raw : fallback;
}

export function sanitizeBpm(raw: unknown, fallback = 88): number {
  return typeof raw === "number" && Number.isFinite(raw)
    ? Math.max(40, Math.min(180, Math.round(raw)))
    : fallback;
}

export function sanitizeTierKey(raw: unknown, fallback: GrooveTierKey = "basic"): GrooveTierKey {
  return raw === "basic" || raw === "variation" || raw === "fill" ? raw : fallback;
}

export function sanitizeNotationMode(raw: unknown, fallback: NotationMode = "coro"): NotationMode {
  return raw === "coro" || raw === "vocal" ? raw : fallback;
}

export function sanitizeMasteryMap(
  raw: unknown,
  fallback: Record<string, GrooveMastery> = {}
): Record<string, GrooveMastery> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return fallback;
  }
  const clean: Record<string, GrooveMastery> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (VALID_GROOVE_IDS.has(k) && (v === "unlearned" || v === "reviewing" || v === "solid")) {
      clean[k] = v;
    }
  }
  return clean;
}

export function sanitizeSongs(raw: unknown, fallback: SongItem[] = []): SongItem[] {
  if (!Array.isArray(raw)) {
    return fallback;
  }
  const today = new Date().toISOString().slice(0, 10);
  const seenIds = new Set<string>();
  return raw
    .filter((item): item is Record<string, unknown> =>
      Boolean(item && typeof item === "object" && !Array.isArray(item))
    )
    .map((item, idx) => {
      const rawUrl = typeof item.referenceUrl === "string" ? item.referenceUrl : "";
      const checkedUrl = normalizeAndValidateUrl(rawUrl);
      const baseId =
        typeof item.id === "string" && item.id.trim()
          ? item.id.trim()
          : `song-imp-${Date.now()}-${idx}`;
      const id = seenIds.has(baseId) ? `${baseId}-${idx}` : baseId;
      seenIds.add(id);

      const rawKey = typeof item.keyNote === "string" ? item.keyNote.trim() : "";
      return {
        id,
        title:
          typeof item.title === "string" && item.title.trim()
            ? item.title.trim()
            : "Bài chưa đặt tên",
        artist:
          typeof item.artist === "string" && item.artist.trim()
            ? item.artist.trim()
            : "Chưa rõ ca sĩ",
        grooveId: sanitizeGrooveId(item.grooveId),
        bpm: sanitizeBpm(item.bpm, 88),
        keyNote: rawKey === "—" ? "" : rawKey,
        structureNote: typeof item.structureNote === "string" ? item.structureNote.trim() : "",
        referenceUrl: checkedUrl.error ? "" : checkedUrl.value,
        beatOffsetSec:
          typeof item.beatOffsetSec === "number" &&
          Number.isFinite(item.beatOffsetSec) &&
          item.beatOffsetSec >= 0 &&
          item.beatOffsetSec <= 3600
            ? Number(item.beatOffsetSec.toFixed(3))
            : undefined,
        status:
          item.status === "learning" || item.status === "okay" || item.status === "band-ready"
            ? item.status
            : "learning",
        updatedAt:
          typeof item.updatedAt === "string" && item.updatedAt.trim()
            ? item.updatedAt.trim()
            : today,
      };
    });
}

export function sanitizeLessons(raw: unknown, fallback: VideoLesson[] = []): VideoLesson[] {
  if (!Array.isArray(raw)) {
    return fallback;
  }
  const today = new Date().toISOString().slice(0, 10);
  const seenIds = new Set<string>();

  return raw
    .filter((item): item is Record<string, unknown> =>
      Boolean(item && typeof item === "object" && !Array.isArray(item))
    )
    .map((item, idx) => {
      const source: VideoLessonSource = item.source === "gdrive" ? "gdrive" : "youtube";
      const videoId = typeof item.videoId === "string" ? item.videoId.trim() : "";
      const rawUrl = typeof item.url === "string" ? item.url : "";
      const checkedUrl = normalizeAndValidateUrl(rawUrl);
      const fallbackUrl =
        source === "youtube"
          ? `https://www.youtube.com/watch?v=${videoId}`
          : `https://drive.google.com/file/d/${videoId}/view`;

      const baseId =
        typeof item.id === "string" && item.id.trim()
          ? item.id.trim()
          : `lesson-imp-${Date.now()}-${idx}`;
      const id = seenIds.has(baseId) ? `${baseId}-${idx}` : baseId;
      seenIds.add(id);

      const rawNotes = Array.isArray(item.notes) ? item.notes : [];
      const notes: LessonTimestampNote[] = rawNotes
        .filter((n): n is Record<string, unknown> =>
          Boolean(n && typeof n === "object" && !Array.isArray(n))
        )
        .map((n, nIdx) => ({
          id: typeof n.id === "string" && n.id.trim() ? n.id.trim() : `note-${id}-${nIdx}`,
          timeSec:
            typeof n.timeSec === "number" && Number.isFinite(n.timeSec) && n.timeSec >= 0
              ? Math.floor(n.timeSec)
              : 0,
          text: typeof n.text === "string" ? n.text.trim() : "",
        }))
        .filter((n) => n.text.length > 0);

      const hasValidGroove = typeof item.grooveId === "string" && VALID_GROOVE_IDS.has(item.grooveId);

      return {
        id,
        title:
          typeof item.title === "string" && item.title.trim()
            ? item.title.trim()
            : `Bài giảng ${idx + 1}`,
        chapter:
          typeof item.chapter === "string" && item.chapter.trim()
            ? item.chapter.trim()
            : "Bài giảng Coro",
        source,
        videoId,
        url: checkedUrl.error || !checkedUrl.value ? fallbackUrl : checkedUrl.value,
        grooveId: hasValidGroove ? (item.grooveId as string) : undefined,
        bpm:
          typeof item.bpm === "number" && Number.isFinite(item.bpm)
            ? sanitizeBpm(item.bpm, 88)
            : undefined,
        completed: Boolean(item.completed),
        lastPositionSec:
          typeof item.lastPositionSec === "number" &&
          Number.isFinite(item.lastPositionSec) &&
          item.lastPositionSec >= 0
            ? Math.floor(item.lastPositionSec)
            : 0,
        notes,
        createdAt:
          typeof item.createdAt === "string" && item.createdAt.trim()
            ? item.createdAt.trim()
            : today,
      };
    })
    .filter((item) => item.videoId.length >= 6);
}

export function sanitizeCompletedTaskIds(raw: unknown, fallback: string[] = []): string[] {
  if (!Array.isArray(raw)) {
    return fallback;
  }
  const dedup = new Set<string>();
  for (const id of raw) {
    if (typeof id === "string" && VALID_TASK_IDS.has(id)) {
      dedup.add(id);
    }
  }
  return Array.from(dedup);
}

export function sanitizeCompletedSyllabusIds(raw: unknown, fallback: string[] = []): string[] {
  if (!Array.isArray(raw)) {
    return fallback;
  }
  const dedup = new Set<string>();
  for (const id of raw) {
    if (typeof id === "string" && VALID_SYLLABUS_IDS.has(id)) {
      dedup.add(id);
    }
  }
  return Array.from(dedup);
}

export function sanitizeSessionLogs(
  raw: unknown,
  fallback: PracticeSessionLog[] = []
): PracticeSessionLog[] {
  if (!Array.isArray(raw)) {
    return fallback;
  }
  return raw
    .filter((l): l is Record<string, unknown> =>
      Boolean(l && typeof l === "object" && !Array.isArray(l))
    )
    .map((l, idx) => ({
      id: typeof l.id === "string" && l.id.trim() ? l.id.trim() : `log-imp-${Date.now()}-${idx}`,
      dateIso: typeof l.dateIso === "string" ? l.dateIso : "",
      minutes:
        typeof l.minutes === "number" && Number.isFinite(l.minutes) && l.minutes > 0
          ? Math.min(600, Math.round(l.minutes))
          : 1,
      grooveName:
        typeof l.grooveName === "string" && l.grooveName.trim()
          ? l.grooveName.trim()
          : "Pop Cơ bản",
      bpm: sanitizeBpm(l.bpm, 88),
      note: typeof l.note === "string" ? l.note : "",
    }));
}

/**
 * Phân tích và làm sạch dữ liệu sao lưu JSON của Nhịp Cajon:
 * - Bắt buộc có ít nhất 1 trường dữ liệu hợp lệ (masteryMap, songs, completedTaskIds, sessionLogs)
 * - Lọc grooveId, taskId hợp lệ theo bộ dữ liệu hiện tại
 * - Chặn URL không phải http(s), kẹp BPM trong [40..180], loại trùng ID
 */
export function parseAndSanitizeBackup(jsonText: string): ParseBackupResult {
  let raw: unknown;
  try {
    raw = JSON.parse(jsonText);
  } catch {
    return {
      ok: false,
      error: "File không phải định dạng JSON hợp lệ.",
    };
  }

  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {
      ok: false,
      error: "Cấu trúc file sao lưu không đúng định dạng.",
    };
  }

  const parsed = raw as {
    masteryMap?: unknown;
    songs?: unknown;
    lessons?: unknown;
    completedTaskIds?: unknown;
    completedSyllabusIds?: unknown;
    sessionLogs?: unknown;
  };

  const data: SanitizedBackupData = {};
  let recognizedFieldCount = 0;

  if (parsed.masteryMap && typeof parsed.masteryMap === "object" && !Array.isArray(parsed.masteryMap)) {
    recognizedFieldCount += 1;
    data.masteryMap = sanitizeMasteryMap(parsed.masteryMap);
  }

  if (Array.isArray(parsed.songs)) {
    recognizedFieldCount += 1;
    data.songs = sanitizeSongs(parsed.songs);
  }

  if (Array.isArray(parsed.lessons)) {
    recognizedFieldCount += 1;
    data.lessons = sanitizeLessons(parsed.lessons);
  }

  if (Array.isArray(parsed.completedTaskIds)) {
    recognizedFieldCount += 1;
    data.completedTaskIds = sanitizeCompletedTaskIds(parsed.completedTaskIds);
  }

  if (Array.isArray(parsed.completedSyllabusIds)) {
    recognizedFieldCount += 1;
    data.completedSyllabusIds = sanitizeCompletedSyllabusIds(parsed.completedSyllabusIds);
  }

  if (Array.isArray(parsed.sessionLogs)) {
    recognizedFieldCount += 1;
    data.sessionLogs = sanitizeSessionLogs(parsed.sessionLogs);
  }

  if (recognizedFieldCount === 0) {
    return {
      ok: false,
      error: "File JSON không chứa dữ liệu sao lưu của Nhịp Cajon.",
    };
  }

  return { ok: true, data };
}
