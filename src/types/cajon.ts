export type TimeSignature = "4/4" | "3/4" | "6/8";

export type NotationMode = "coro" | "vocal";

export type GrooveCategory = "pop-ballad" | "upbeat" | "latin-bolero" | "odd-meter";

export type GrooveTierKey = "basic" | "variation" | "fill";

export type GrooveMastery = "unlearned" | "reviewing" | "solid";

export type SongStatus = "learning" | "okay" | "band-ready";

export type Hand = "R" | "L" | "";

export interface StepCell {
  /** 0 = nghỉ, 1 = thường, 2 = nhấn mạnh */
  bass: 0 | 1 | 2;
  /** 0 = nghỉ, 1 = thường, 2 = nhấn mạnh */
  snare: 0 | 1 | 2;
  /** 0 = nghỉ, 1 = chạm nhẹ (ghost note) */
  ghost: 0 | 1;
  /** Tay đánh gợi ý */
  hand: Hand;
}

export interface StepPattern {
  steps: StepCell[];
  coroText: string;
  vocalText: string;
  description: string;
}

export type ChordFeel =
  | "pop"
  | "ballad"
  | "slowsurf"
  | "slowrock"
  | "disco"
  | "funk"
  | "reggae"
  | "bolero"
  | "rumba"
  | "chacha"
  | "valse"
  | "bossa";

export interface GroovePreset {
  id: string;
  name: string;
  shortName: string;
  category: GrooveCategory;
  difficulty: "Cơ bản" | "Trung bình" | "Nâng cao";
  timeSignature: TimeSignature;
  defaultBpm: number;
  bpmRange: [number, number];
  summary: string;
  coroTip: string;
  exampleSongs: string[];
  chordFeel: ChordFeel;
  tiers: {
    basic: StepPattern;
    variation: StepPattern;
    fill: StepPattern;
  };
}

export interface SongItem {
  id: string;
  title: string;
  artist: string;
  grooveId: string;
  bpm: number;
  keyNote: string;
  structureNote: string;
  referenceUrl: string;
  /** Mốc giây bắt đầu Phách 1 (Bùm) trên bản nhạc để ghép đồng bộ trống mẫu */
  beatOffsetSec?: number;
  status: SongStatus;
  updatedAt: string;
}

export interface PracticeSessionLog {
  id: string;
  dateIso: string;
  minutes: number;
  grooveName: string;
  bpm: number;
  note: string;
}

export interface RecordedTake {
  id: string;
  title: string;
  createdAt: string;
  durationSec: number;
  bpm: number;
  url: string;
  mimeType: string;
}

export interface StudioLaunchOptions {
  /** Mã bài tập khởi động cổ tay Coro nạp thẳng lên lưới 16 bước */
  warmupDrillId?: string;
  /** Tự bật chế độ 3 ô nhịp + 1 Câu báo */
  autoFill3Plus1?: boolean;
  /** Tự bật Gap Click (3 ô có · 1 ô im lặng) */
  gapClickEnabled?: boolean;
  /** Tự bật Đệm Guitar Acoustic mẫu */
  guitarEnabled?: boolean;
  /** Bật/tắt tiếng Cajon mẫu (ví dụ tắt để tự kiểm với Click) */
  cajonEnabled?: boolean;
}

export interface StudioLaunchRequest {
  seq: number;
  options: StudioLaunchOptions;
}

export interface StudioContextSong {
  id: string;
  title: string;
  artist: string;
  grooveId?: string;
  bpm: number;
  keyNote?: string;
  structureNote: string;
  referenceUrl: string;
  beatOffsetSec?: number;
}

export type VideoLessonSource = "youtube" | "gdrive";

export interface LessonTimestampNote {
  id: string;
  timeSec: number;
  text: string;
}

export interface VideoLesson {
  id: string;
  title: string;
  chapter: string;
  source: VideoLessonSource;
  videoId: string;
  url: string;
  grooveId?: string;
  bpm?: number;
  completed: boolean;
  lastPositionSec: number;
  notes: LessonTimestampNote[];
  createdAt: string;
}
