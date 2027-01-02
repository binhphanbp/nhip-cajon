import type { ChordFeel } from "../types/cajon.ts";

export interface ParsedSongKey {
  rootSemitone: number;
  rootName: string;
  isMinor: boolean;
  displayLabel: string;
}

export interface GuitarProgression {
  displayKey: string;
  chordNames: string[];
  /** 4 ô nhịp, mỗi ô nhịp gồm [nốt bass trầm, 3 nốt hợp âm dây trên] tính theo Hz */
  bars: number[][];
}

const NOTE_NAMES_SHARP = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const NOTE_NAMES_FLAT = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];

const ROOT_MAP: Record<string, { semitone: number; preferFlat: boolean }> = {
  c: { semitone: 0, preferFlat: false },
  "c#": { semitone: 1, preferFlat: false },
  db: { semitone: 1, preferFlat: true },
  d: { semitone: 2, preferFlat: false },
  "d#": { semitone: 3, preferFlat: false },
  eb: { semitone: 3, preferFlat: true },
  e: { semitone: 4, preferFlat: false },
  f: { semitone: 5, preferFlat: true },
  "f#": { semitone: 6, preferFlat: false },
  gb: { semitone: 6, preferFlat: true },
  g: { semitone: 7, preferFlat: false },
  "g#": { semitone: 8, preferFlat: false },
  ab: { semitone: 8, preferFlat: true },
  a: { semitone: 9, preferFlat: false },
  "a#": { semitone: 10, preferFlat: false },
  bb: { semitone: 10, preferFlat: true },
  b: { semitone: 11, preferFlat: false },
};

function midiToHz(midi: number): number {
  return Number((440 * Math.pow(2, (midi - 69) / 12)).toFixed(2));
}

function semitoneToNoteName(semitone: number, preferFlat: boolean): string {
  const idx = ((semitone % 12) + 12) % 12;
  return preferFlat ? NOTE_NAMES_FLAT[idx] : NOTE_NAMES_SHARP[idx];
}

/**
 * Phân tích tên giọng tiếng Việt hoặc quốc tế (ví dụ: "C trưởng", "D thứ", "C# thứ", "Am", "Bb").
 * Mặc định trả về C trưởng nếu để trống hoặc không nhận diện được.
 */
export function parseSongKey(keyNote?: string): ParsedSongKey {
  const raw = (keyNote ?? "").trim();
  if (!raw) {
    return { rootSemitone: 0, rootName: "C", isMinor: false, displayLabel: "C trưởng" };
  }

  const normalized = raw
    .replace(/♯/g, "#")
    .replace(/♭/g, "b")
    .replace(/\s+/g, " ")
    .trim();

  const match = normalized.match(/^([A-Ga-g])([#b]?)\s*(.*)$/);
  if (!match) {
    return { rootSemitone: 0, rootName: "C", isMinor: false, displayLabel: "C trưởng" };
  }

  const letter = match[1].toLowerCase();
  const accidental = match[2];
  const rest = match[3].toLowerCase();
  const lookup = ROOT_MAP[`${letter}${accidental}`];
  if (!lookup) {
    return { rootSemitone: 0, rootName: "C", isMinor: false, displayLabel: "C trưởng" };
  }

  const isMinor =
    rest.startsWith("m") && !rest.startsWith("maj")
      ? true
      : rest.includes("thứ") || rest.includes("thu") || rest.includes("minor");

  const rootName = semitoneToNoteName(lookup.semitone, lookup.preferFlat);
  return {
    rootSemitone: lookup.semitone,
    rootName,
    isMinor,
    displayLabel: `${rootName} ${isMinor ? "thứ" : "trưởng"}`,
  };
}

function buildGuitarVoicing(rootSemitone: number, quality: "maj" | "min" | "dom7"): number[] {
  // Đưa nốt bass về tầm dây trầm guitar acoustic: E2 (40) .. D#3 (51)
  const bassMidi = rootSemitone >= 4 ? 36 + rootSemitone : 48 + rootSemitone;
  const thirdInterval = quality === "min" ? 3 : 4;
  const fifthInterval = 7;

  // Xếp 3 dây trên trong khoảng đẹp của guitar (G3..E4 = MIDI 55..67)
  const upperIntervals =
    quality === "dom7"
      ? [thirdInterval + 12, 10 + 12, 12 + 12]
      : [fifthInterval + 12, 12 + 12, thirdInterval + 12];

  const upperMidis = upperIntervals
    .map((offset) => {
      let note = bassMidi + offset;
      while (note > 67) note -= 12;
      while (note < 52) note += 12;
      return note;
    })
    .sort((a, b) => a - b);

  return [bassMidi, ...upperMidis].map(midiToHz);
}

/**
 * Sinh vòng hợp âm 4 ô nhịp sát thể loại và đúng giọng của bài hát đang tập:
 * - Trưởng: I – V – vi – IV (Pop / Ballad / Valse / Bossa)
 * - Thứ (Bolero / Slow Rock / Rumba / Cha-cha): i – iv – V7 – i
 * - Thứ (Pop / Disco / Funk / Bossa): i – VI – III – VII
 */
export function getGuitarProgression(
  keyNote: string | undefined,
  feel: ChordFeel
): GuitarProgression {
  const parsed = parseSongKey(keyNote);
  const preferFlat = parsed.rootName.includes("b") || parsed.rootName === "F";

  const useClassicMinorCadence =
    parsed.isMinor &&
    (feel === "bolero" ||
      feel === "slowrock" ||
      feel === "slowsurf" ||
      feel === "rumba" ||
      feel === "chacha" ||
      feel === "valse");

  const specs: Array<{ interval: number; quality: "maj" | "min" | "dom7" }> = !parsed.isMinor
    ? [
        { interval: 0, quality: "maj" },
        { interval: 7, quality: "maj" },
        { interval: 9, quality: "min" },
        { interval: 5, quality: "maj" },
      ]
    : useClassicMinorCadence
      ? [
          { interval: 0, quality: "min" },
          { interval: 5, quality: "min" },
          { interval: 7, quality: "dom7" },
          { interval: 0, quality: "min" },
        ]
      : [
          { interval: 0, quality: "min" },
          { interval: 8, quality: "maj" },
          { interval: 3, quality: "maj" },
          { interval: 10, quality: "maj" },
        ];

  const chordNames: string[] = [];
  const bars: number[][] = [];

  for (const spec of specs) {
    const semi = (parsed.rootSemitone + spec.interval) % 12;
    const note = semitoneToNoteName(semi, preferFlat);
    const suffix = spec.quality === "min" ? "m" : spec.quality === "dom7" ? "7" : "";
    chordNames.push(`${note}${suffix}`);
    bars.push(buildGuitarVoicing(semi, spec.quality));
  }

  return {
    displayKey: parsed.displayLabel,
    chordNames,
    bars,
  };
}
