import { GROOVE_PRESETS } from "../data/grooves.ts";
import type { VideoLessonSource } from "../types/cajon.ts";
import { normalizeVietnamese } from "./text.ts";

export interface ParsedVideoUrl {
  ok: true;
  source: VideoLessonSource;
  videoId: string;
  canonicalUrl: string;
  playlistId?: string;
}

export interface ParsedPlaylistOnlyUrl {
  ok: true;
  playlistOnly: true;
  playlistId: string;
  canonicalUrl: string;
}

export interface ParsedVideoError {
  ok: false;
  error: string;
}

export type ParseVideoLinkResult = ParsedVideoUrl | ParsedPlaylistOnlyUrl | ParsedVideoError;

const YT_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const YT_PLAYLIST_RE = /^[a-zA-Z0-9_-]{10,64}$/;
const GDRIVE_ID_RE = /^[a-zA-Z0-9_-]{15,80}$/;

function ensureHttpsPrefix(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^(?:www\.|m\.)?(?:youtube\.com|youtu\.be|drive\.google\.com)\//i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

/**
 * Phân tích URL video YouTube (watch, youtu.be, shorts, embed, playlist) hoặc Google Drive file (/file/d/<ID>).
 * Chặn các giao thức nguy hiểm và trả thông báo tiếng Việt rõ ràng khi link sai.
 */
export function parseVideoUrl(rawUrl: string): ParseVideoLinkResult {
  const prepared = ensureHttpsPrefix(rawUrl);
  if (!prepared) {
    return { ok: false, error: "Chưa nhập đường dẫn video." };
  }

  let parsed: URL;
  try {
    parsed = new URL(prepared);
  } catch {
    return { ok: false, error: "Đường dẫn không hợp lệ. Dán link YouTube hoặc Google Drive." };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, error: "Chỉ hỗ trợ đường dẫn http:// hoặc https://." };
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, "").replace(/^m\./, "");

  // 1. YouTube (watch, shorts, embed, live, youtu.be, playlist)
  if (host === "youtube.com" || host === "youtube-nocookie.com" || host === "youtu.be") {
    const rawList = parsed.searchParams.get("list")?.trim() ?? "";
    const playlistId = YT_PLAYLIST_RE.test(rawList) ? rawList : undefined;

    let videoId = "";
    if (host === "youtu.be") {
      videoId = parsed.pathname.split("/").filter(Boolean)[0] ?? "";
    } else {
      const segs = parsed.pathname.split("/").filter(Boolean);
      if (parsed.searchParams.get("v")) {
        videoId = parsed.searchParams.get("v")!.trim();
      } else if (
        segs.length >= 2 &&
        (segs[0] === "embed" || segs[0] === "shorts" || segs[0] === "live" || segs[0] === "v")
      ) {
        videoId = segs[1];
      }
    }

    if (YT_ID_RE.test(videoId)) {
      return {
        ok: true,
        source: "youtube",
        videoId,
        canonicalUrl: `https://www.youtube.com/watch?v=${videoId}`,
        playlistId,
      };
    }

    if (playlistId) {
      return {
        ok: true,
        playlistOnly: true,
        playlistId,
        canonicalUrl: `https://www.youtube.com/playlist?list=${playlistId}`,
      };
    }

    return {
      ok: false,
      error: "Link YouTube chưa chứa mã video (v=...) hoặc mã danh sách phát (list=...).",
    };
  }

  // 2. Google Drive file fallback (drive.google.com/file/d/<ID>/view hoặc open?id=<ID>)
  if (host === "drive.google.com") {
    const fileMatch = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    const paramId = parsed.searchParams.get("id")?.trim() ?? "";
    const fileId = fileMatch?.[1] ?? paramId;

    if (GDRIVE_ID_RE.test(fileId)) {
      return {
        ok: true,
        source: "gdrive",
        videoId: fileId,
        canonicalUrl: `https://drive.google.com/file/d/${fileId}/view`,
      };
    }

    if (parsed.pathname.includes("/folders/")) {
      return {
        ok: false,
        error: "Đây là link thư mục Drive. Hãy dùng link từng video hoặc link Playlist YouTube.",
      };
    }

    return { ok: false, error: "Không tìm thấy mã tệp video trong đường dẫn Google Drive." };
  }

  return {
    ok: false,
    error: "Hiện hỗ trợ link YouTube (Unlisted / Playlist) và link tệp video Google Drive.",
  };
}

export function extractYouTubePlaylistId(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;
  if (/^(PL|UU|OLAK|FL|LL)[a-zA-Z0-9_-]{8,}$/.test(trimmed)) {
    return trimmed;
  }
  const parsed = parseVideoUrl(trimmed);
  if (!parsed.ok) return null;
  if ("playlistOnly" in parsed) return parsed.playlistId;
  return parsed.playlistId ?? null;
}

export function getYouTubeThumbnailUrl(videoId: string): string {
  return `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/mqdefault.jpg`;
}

export function getGoogleDrivePreviewUrl(fileId: string): string {
  return `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview`;
}

/**
 * Tự nhận diện điệu Coro Cajon & BPM gợi ý dựa theo tên bài giảng (hỗ trợ không dấu tiếng Việt).
 */
export function inferGrooveFromTitle(title: string): { grooveId: string; bpm: number } | null {
  const norm = normalizeVietnamese(title).replace(/[-–—_]+/g, " ").replace(/\s+/g, " ").trim();
  if (!norm) return null;

  const rules: Array<{ patterns: string[]; grooveId: string }> = [
    { patterns: ["slow rock", "slowrock", "6/8", "nhip 6/8"], grooveId: "slow-rock-68" },
    { patterns: ["slow surf", "slowsurf", "surf ballad", "dieu surf"], grooveId: "slow-surf-44" },
    { patterns: ["reggae", "one drop", "onedrop"], grooveId: "reggae-44" },
    { patterns: ["single stroke", "dao tay", "16th", "ghost note", "lot tay"], grooveId: "pop-single-stroke" },
    { patterns: ["ballad", "balad"], grooveId: "ballad-44" },
    { patterns: ["bolero", "bo le ro"], grooveId: "bolero-44" },
    { patterns: ["rumba", "rhumba"], grooveId: "rumba-44" },
    { patterns: ["cha cha", "chacha", "chachacha"], grooveId: "chachacha-44" },
    { patterns: ["bossa", "bossanova"], grooveId: "bossa-nova" },
    { patterns: ["funk", "funky"], grooveId: "funky-44" },
    { patterns: ["disco", "remix", "vinahouse", "four on the floor"], grooveId: "disco-44" },
    { patterns: ["valse", "waltz", "dieu van", "nhac van", "3/4", "nhip 3/4"], grooveId: "valse-34" },
    { patterns: ["pop", "co ban", "can ban", "nhap mon", "buoi 1", "bai 1"], grooveId: "pop-basic" },
  ];

  for (const rule of rules) {
    if (rule.patterns.some((kw) => norm.includes(kw))) {
      const found = GROOVE_PRESETS.find((g) => g.id === rule.grooveId);
      if (found) {
        return { grooveId: found.id, bpm: found.defaultBpm };
      }
    }
  }
  return null;
}

export interface BulkParsedLessonCandidate {
  title: string;
  hasExplicitTitle: boolean;
  chapter: string;
  source: VideoLessonSource;
  videoId: string;
  url: string;
  grooveId?: string;
  bpm?: number;
}

export interface BulkParseResult {
  items: BulkParsedLessonCandidate[];
  playlistIds: string[];
  invalidLines: Array<{ lineNumber: number; text: string; reason: string }>;
}

/**
 * Phân tích nhiều dòng link bài giảng người dùng dán vào:
 * Hỗ trợ:
 * - "https://youtu.be/abc12345678"
 * - "Bài 1 - Pop cơ bản | https://youtu.be/abc12345678"
 * - "Bài 2: Bolero - https://www.youtube.com/watch?v=abc12345678"
 * Tự động loại trùng videoId trong cùng danh sách dán.
 */
export function parseBulkLessonLines(rawText: string, defaultChapter: string): BulkParseResult {
  const lines = rawText.split(/\r?\n/);
  const items: BulkParsedLessonCandidate[] = [];
  const playlistIds: string[] = [];
  const invalidLines: Array<{ lineNumber: number; text: string; reason: string }> = [];
  const seenKeys = new Set<string>();
  const seenPlaylists = new Set<string>();
  const chapterClean = defaultChapter.trim() || "Bài giảng Coro";

  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed) return;

    let explicitTitle = "";
    let urlPart = trimmed;

    if (trimmed.includes("|")) {
      const [left, ...rest] = trimmed.split("|");
      explicitTitle = left.trim();
      urlPart = rest.join("|").trim();
    } else {
      const urlMatch = trimmed.match(/https?:\/\/\S+/i);
      if (urlMatch) {
        urlPart = urlMatch[0];
        explicitTitle = trimmed
          .slice(0, urlMatch.index)
          .replace(/[-–:|•]+\s*$/, "")
          .trim();
      }
    }

    const parsed = parseVideoUrl(urlPart);
    if (!parsed.ok) {
      invalidLines.push({ lineNumber: idx + 1, text: trimmed, reason: parsed.error });
      return;
    }

    if ("playlistOnly" in parsed) {
      if (!seenPlaylists.has(parsed.playlistId)) {
        seenPlaylists.add(parsed.playlistId);
        playlistIds.push(parsed.playlistId);
      }
      return;
    }

    const dedupKey = `${parsed.source}:${parsed.videoId}`;
    if (seenKeys.has(dedupKey)) return;
    seenKeys.add(dedupKey);

    const inferred = explicitTitle ? inferGrooveFromTitle(explicitTitle) : null;
    items.push({
      title: explicitTitle || `Bài giảng ${items.length + 1}`,
      hasExplicitTitle: Boolean(explicitTitle),
      chapter: chapterClean,
      source: parsed.source,
      videoId: parsed.videoId,
      url: parsed.canonicalUrl,
      grooveId: inferred?.grooveId,
      bpm: inferred?.bpm,
    });
  });

  return { items, playlistIds, invalidLines };
}

export function formatSecondsClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

/**
 * Lấy tiêu đề thật của video YouTube (hỗ trợ cả Unlisted & Public) trực tiếp từ trình duyệt qua oEmbed.
 */
export async function fetchYouTubeVideoTitle(videoId: string): Promise<string | null> {
  if (typeof fetch !== "function" || !YT_ID_RE.test(videoId)) return null;
  const watchUrl = encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`);
  const endpoints = [
    `https://www.youtube.com/oembed?url=${watchUrl}&format=json`,
    `https://noembed.com/embed?url=${watchUrl}`,
  ];

  for (const endpoint of endpoints) {
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 5000);
      const res = await fetch(endpoint, { signal: controller.signal });
      window.clearTimeout(timer);
      if (!res.ok) continue;
      const json = (await res.json()) as { title?: unknown };
      if (typeof json.title === "string" && json.title.trim()) {
        return json.title.trim();
      }
    } catch {
      // Thử endpoint dự phòng tiếp theo
    }
  }
  return null;
}
