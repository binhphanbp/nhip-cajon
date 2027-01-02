import assert from "node:assert/strict";
import test from "node:test";
import {
  CORO_SYLLABUS_SESSIONS,
  CORO_WARMUP_DRILLS,
  LIVE_BAND_TIPS,
  SONG_DYNAMIC_MAP,
} from "../src/data/curriculum.ts";
import { GROOVE_PRESETS } from "../src/data/grooves.ts";
import { CORO_TECHNIQUE_CARDS, ROADMAP_STAGES } from "../src/data/roadmap.ts";
import { DEFAULT_SONGS } from "../src/data/songs.ts";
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
} from "../src/utils/backup.ts";
import {
  extractYouTubePlaylistId,
  formatSecondsClock,
  inferGrooveFromTitle,
  parseBulkLessonLines,
  parseVideoUrl,
} from "../src/utils/videoLessons.ts";
import {
  formatStepCellToken,
  formatStepsNotation,
  matchesVietnameseQuery,
  normalizeAndValidateUrl,
  normalizeVietnamese,
} from "../src/utils/text.ts";
import { getGuitarProgression, parseSongKey } from "../src/utils/chords.ts";
import {
  formatBeatOffsetClock,
  getNextAbsoluteStepAtMediaTime,
  getSongGridPositionForStep,
  getStepDurationInSongSec,
  mediaSecToAudioCtxTime,
  readSmoothedMediaSec,
  updateSmoothedMediaAnchor,
} from "../src/utils/songSync.ts";
import {
  computeSpatialVelocity,
  evaluateHitTiming,
  getSuggestedZonesForCell,
  markTargetVoiceMatched,
  summarizeTimingTendency,
  type ExpectedHitTarget,
} from "../src/utils/timing.ts";

test("GROOVE_PRESETS: toàn bộ 13 điệu x 3 nấc đều chuẩn số bước, BPM và khớp 100% giữa steps và coroText/vocalText", () => {
  assert.equal(GROOVE_PRESETS.length, 13);

  const ids = new Set<string>();
  for (const groove of GROOVE_PRESETS) {
    assert.ok(!ids.has(groove.id), `Trùng groove id: ${groove.id}`);
    ids.add(groove.id);

    const expectedLen = groove.timeSignature === "4/4" ? 16 : 12;
    assert.ok(groove.bpmRange[0] >= 40 && groove.bpmRange[1] <= 180, `${groove.id}: bpmRange ngoài [40,180]`);
    assert.ok(
      groove.defaultBpm >= groove.bpmRange[0] && groove.defaultBpm <= groove.bpmRange[1],
      `${groove.id}: defaultBpm (${groove.defaultBpm}) nằm ngoài bpmRange [${groove.bpmRange.join(", ")}]`
    );
    assert.ok(groove.exampleSongs.length >= 2, `${groove.id}: cần ít nhất 2 bài gợi ý`);

    for (const tierKey of ["basic", "variation", "fill"] as const) {
      const pattern = groove.tiers[tierKey];
      assert.equal(
        pattern.steps.length,
        expectedLen,
        `${groove.id}.${tierKey}: cần ${expectedLen} bước cho nhịp ${groove.timeSignature}`
      );

      // Kiểm tra từng bước hợp lệ và khớp tuyệt đối với coroText
      const coroTokens = pattern.coroText.trim().split(/\s+/);
      const vocalTokens = pattern.vocalText.trim().split(/\s+/);
      assert.equal(coroTokens.length, expectedLen, `${groove.id}.${tierKey}: coroText sai số bước`);
      assert.equal(vocalTokens.length, expectedLen, `${groove.id}.${tierKey}: vocalText sai số bước`);

      pattern.steps.forEach((cell, idx) => {
        assert.ok([0, 1, 2].includes(cell.bass), `${groove.id}.${tierKey}[${idx}]: bass không hợp lệ`);
        assert.ok([0, 1, 2].includes(cell.snare), `${groove.id}.${tierKey}[${idx}]: snare không hợp lệ`);
        assert.ok([0, 1].includes(cell.ghost), `${groove.id}.${tierKey}[${idx}]: ghost không hợp lệ`);
        assert.ok(["R", "L", ""].includes(cell.hand), `${groove.id}.${tierKey}[${idx}]: hand không hợp lệ`);

        const expectedCoroToken = formatStepCellToken(cell, "coro");
        assert.equal(
          coroTokens[idx],
          expectedCoroToken,
          `${groove.id}.${tierKey}[${idx}]: coroText (${coroTokens[idx]}) lệch so với steps (${expectedCoroToken})`
        );

        const isRest = cell.bass === 0 && cell.snare === 0 && cell.ghost === 0;
        if (isRest) {
          assert.equal(vocalTokens[idx], "·", `${groove.id}.${tierKey}[${idx}]: vocalText phải là · ở ô nghỉ`);
        } else {
          assert.notEqual(vocalTokens[idx], "·", `${groove.id}.${tierKey}[${idx}]: vocalText không được là · ở ô có tiếng`);
        }

        // Cú đánh đôi B+S (Disco, Bossa) luôn dùng tay Trái đánh Snare (hand === "L") để tay Phải đánh Bass
        if (cell.bass > 0 && cell.snare > 0) {
          assert.equal(
            cell.hand,
            "L",
            `${groove.id}.${tierKey}[${idx}]: B+S đồng thời không được để tay Phải đánh cả hai`
          );
        }

        // Kiểm tra không bị nhảy cùng 1 tay giữa 2 bước 16th liền kề (kể cả khi lặp từ bước cuối về phách 1)
        const nextIdx = (idx + 1) % expectedLen;
        const nextCell = pattern.steps[nextIdx];
        const currSingleVoice =
          !isRest && !(cell.bass > 0 && cell.snare > 0) && cell.hand !== "";
        const nextSingleVoice =
          (nextCell.bass > 0 || nextCell.snare > 0 || nextCell.ghost > 0) &&
          !(nextCell.bass > 0 && nextCell.snare > 0) &&
          nextCell.hand !== "";
        if (currSingleVoice && nextSingleVoice) {
          assert.notEqual(
            cell.hand,
            nextCell.hand,
            `${groove.id}.${tierKey}[${idx}->${nextIdx}]: lỗi tay kẹt cùng tay ${cell.hand} ở 2 bước 16th liền nhau`
          );
        }
      });
    }
  }
});

test("DEFAULT_SONGS: toàn bộ bài hát mẫu liên kết đúng grooveId, BPM và status hợp lệ", () => {
  const validGrooveIds = new Set(GROOVE_PRESETS.map((g) => g.id));
  const ids = new Set<string>();

  for (const song of DEFAULT_SONGS) {
    assert.ok(!ids.has(song.id), `Trùng song id: ${song.id}`);
    ids.add(song.id);
    assert.ok(song.title.trim().length > 0);
    assert.ok(validGrooveIds.has(song.grooveId), `Song ${song.title} dùng grooveId không tồn tại: ${song.grooveId}`);
    assert.ok(song.bpm >= 40 && song.bpm <= 180, `Song ${song.title} BPM ngoài [40,180]: ${song.bpm}`);
    assert.ok(["learning", "okay", "band-ready"].includes(song.status));
    const parsedUrl = parseVideoUrl(song.referenceUrl);
    assert.equal(
      parsedUrl.ok && !("playlistOnly" in parsedUrl) && parsedUrl.source === "youtube",
      true,
      `Song ${song.title} cần link YouTube nhúng hợp lệ, hiện có: ${song.referenceUrl}`
    );
  }
});

test("Guitar chords & key parser: nhận diện giọng tiếng Việt/quốc tế và sinh đúng vòng hợp âm sát thể loại", () => {
  assert.equal(parseSongKey("C trưởng").displayLabel, "C trưởng");
  assert.equal(parseSongKey("D thứ").displayLabel, "D thứ");
  assert.equal(parseSongKey("C# thứ").displayLabel, "C# thứ");
  assert.equal(parseSongKey("Am").displayLabel, "A thứ");
  assert.equal(parseSongKey("").displayLabel, "C trưởng");

  const popC = getGuitarProgression("C trưởng", "pop");
  assert.deepEqual(popC.chordNames, ["C", "G", "Am", "F"]);
  assert.equal(popC.bars.length, 4);

  const balladG = getGuitarProgression("G trưởng", "ballad");
  assert.deepEqual(balladG.chordNames, ["G", "D", "Em", "C"]);

  const boleroDm = getGuitarProgression("D thứ", "bolero");
  assert.deepEqual(boleroDm.chordNames, ["Dm", "Gm", "A7", "Dm"]);

  const slowRockEm = getGuitarProgression("E thứ", "slowrock");
  assert.deepEqual(slowRockEm.chordNames, ["Em", "Am", "B7", "Em"]);

  const funkCSharpMinor = getGuitarProgression("C# thứ", "funk");
  assert.deepEqual(funkCSharpMinor.chordNames, ["C#m", "A", "E", "B"]);
  for (const bar of funkCSharpMinor.bars) {
    assert.equal(bar.length, 4);
    assert.ok(bar.every((hz) => hz > 70 && hz < 500));
  }
});

test("SongSync phase-lock engine: khóa mốc phách 1, co giãn theo tốc độ 0.75x và bám lại tức thì khi tua/lặp A-B", () => {
  // 92 BPM, nhịp 4/4 -> mỗi bước 16th = 60 / (92 * 4) = 0.16304s
  const stepDur = getStepDurationInSongSec(92, "4/4");
  assert.ok(Math.abs(stepDur - 60 / 368) < 1e-6);

  // Vừa bấm Khớp phách 1 tại giây 16.40 (kể cả sau độ trễ tick 28ms) -> bước kế tiếp vẫn khớp đúng bước 0 (Bùm phách 1)
  assert.equal(getNextAbsoluteStepAtMediaTime(16.405, 16.4, 92, "4/4"), 0);
  const stepAtAnchor = getNextAbsoluteStepAtMediaTime(16.428, 16.4, 92, "4/4");
  assert.equal(stepAtAnchor, 0);
  const pos0 = getSongGridPositionForStep(stepAtAnchor, 16.4, 92, "4/4", 16);
  assert.equal(pos0.stepInBar, 0);
  assert.equal(pos0.barNumber, 1);

  // Tua ngược trước mốc phách 1 vẫn giữ chuẩn vòng 16 bước (không ra số âm)
  const posBefore = getSongGridPositionForStep(-1, 16.4, 92, "4/4", 16);
  assert.equal(posBefore.stepInBar, 15);
  assert.equal(posBefore.barNumber, 1);

  // Ở tốc độ 0.75x, 1 bước nhạc dài 0.16304s phải tương ứng 0.16304 / 0.75 = 0.21739s trên AudioContext
  const anchor0 = { mediaSec: 16.4, audioCtxSec: 100.0, playbackRate: 0.75 };
  const nextStepAudioTime = mediaSecToAudioCtxTime(16.4 + stepDur, anchor0);
  assert.ok(Math.abs(nextStepAudioTime - (100.0 + stepDur / 0.75)) < 1e-6);

  // Lọc nhiễu nhỏ (<140ms) và bám tức thì khi tua xa (>=140ms)
  const smoothRes = updateSmoothedMediaAnchor(anchor0, readSmoothedMediaSec(anchor0, 100.2) + 0.04, 100.2, 0.75);
  assert.equal(smoothRes.jumped, false);
  const seekRes = updateSmoothedMediaAnchor(smoothRes.anchor, 35.0, 100.4, 0.75);
  assert.equal(seekRes.jumped, true);
  assert.equal(seekRes.anchor.mediaSec, 35.0);

  // Chu kỳ 3+1 Auto Fill: barIndex phải lặp chuẩn 0,1,2,3 ở các ô nhịp sau (ví dụ ô 4 và ô 8 đều là 3)
  assert.equal(getSongGridPositionForStep(16 * 3, 0, 92, "4/4", 16).barIndex, 3);
  assert.equal(getSongGridPositionForStep(16 * 7, 0, 92, "4/4", 16).barIndex, 3);
  assert.equal(getSongGridPositionForStep(16 * 4, 0, 92, "4/4", 16).barIndex, 0);

  assert.equal(formatBeatOffsetClock(16.42), "00:16.42");
  assert.equal(formatBeatOffsetClock(75.5), "01:15.50");
});

test("ROADMAP_STAGES & CORO_TECHNIQUE_CARDS: toàn bộ task ID duy nhất và targetGrooveId hợp lệ", () => {
  assert.equal(CORO_TECHNIQUE_CARDS.length, 4);
  const validGrooveIds = new Set(GROOVE_PRESETS.map((g) => g.id));
  const taskIds = new Set<string>();

  for (const stage of ROADMAP_STAGES) {
    assert.ok(stage.tasks.length >= 3);
    for (const task of stage.tasks) {
      assert.ok(!taskIds.has(task.id), `Trùng task id: ${task.id}`);
      taskIds.add(task.id);
      if (task.targetGrooveId) {
        assert.ok(validGrooveIds.has(task.targetGrooveId), `Task ${task.id} dùng grooveId không tồn tại`);
      }
      if (task.targetBpm !== undefined) {
        assert.ok(task.targetBpm >= 40 && task.targetBpm <= 180, `Task ${task.id} BPM không hợp lệ`);
      }
    }
  }
});

test("normalizeVietnamese & matchesVietnameseQuery: tìm kiếm không dấu tiếng Việt chuẩn xác", () => {
  assert.equal(normalizeVietnamese("Điệu Pop Cơ Bản"), "dieu pop co ban");
  assert.equal(normalizeVietnamese("Sầu Tím Thiệp Hồng"), "sau tim thiep hong");
  assert.equal(normalizeVietnamese("Bốn   Chữ   Lắm"), "bon chu lam");
  assert.equal(matchesVietnameseQuery("Nơi Này Có Anh", "noi nay"), true);
  assert.equal(matchesVietnameseQuery("Sầu Tím Thiệp Hồng", "sau tim"), true);
  assert.equal(matchesVietnameseQuery("Điệu Valse 3/4", "dieu valse"), true);
  assert.equal(matchesVietnameseQuery("Bolero Trữ Tình", "disco"), false);
});

test("normalizeAndValidateUrl: chuẩn hóa link hợp lệ và chặn giao thức nguy hiểm", () => {
  assert.deepEqual(normalizeAndValidateUrl(""), { value: "" });
  assert.deepEqual(normalizeAndValidateUrl("   "), { value: "" });

  const withHttps = normalizeAndValidateUrl("https://youtube.com/watch?v=abc123");
  assert.equal(withHttps.error, undefined);
  assert.equal(withHttps.value, "https://youtube.com/watch?v=abc123");

  const bareDomain = normalizeAndValidateUrl("youtu.be/xyz");
  assert.equal(bareDomain.error, undefined);
  assert.equal(bareDomain.value, "https://youtu.be/xyz");

  const jsUrl = normalizeAndValidateUrl("javascript:alert(1)");
  assert.ok(jsUrl.error);

  const dataUrl = normalizeAndValidateUrl("data:text/html,<h1>x</h1>");
  assert.ok(dataUrl.error);

  const invalidHost = normalizeAndValidateUrl("not-a-valid-url");
  assert.ok(invalidHost.error);
});

test("formatStepsNotation: định dạng chuẩn giữa B·S·g và Bùm·Chát", () => {
  const sample = GROOVE_PRESETS[0].tiers.basic.steps.slice(0, 5);
  assert.equal(formatStepsNotation(sample, "coro"), "B(R) · · · S(L)");
  assert.equal(formatStepsNotation(sample, "vocal"), "Bùm · · · Chát");
});

test("parseAndSanitizeBackup: từ chối JSON lỗi hoặc rỗng, làm sạch dữ liệu bẩn và giữ trọn dữ liệu hợp lệ", () => {
  assert.equal(parseAndSanitizeBackup("{broken json").ok, false);
  assert.equal(parseAndSanitizeBackup("[]").ok, false);
  assert.equal(parseAndSanitizeBackup("{}").ok, false);
  assert.equal(parseAndSanitizeBackup(JSON.stringify({ unrelated: 123 })).ok, false);

  const dirtyPayload = {
    masteryMap: {
      "pop-basic": "solid",
      "non-existent-groove": "solid",
      "ballad-44": "hacked-status",
    },
    songs: [
      {
        id: "s-custom",
        title: "  Bài Kiểm Thử  ",
        artist: "",
        grooveId: "unknown-groove",
        bpm: 999,
        keyNote: "Am",
        structureNote: "Note",
        referenceUrl: "javascript:alert(1)",
        status: "band-ready",
      },
      {
        id: "s-valid-url",
        title: "Bài Có Link",
        artist: "Band A",
        grooveId: "bolero-44",
        bpm: 20,
        referenceUrl: "youtube.com/watch?v=test",
        status: "invalid-status",
      },
    ],
    completedTaskIds: ["s1-posture", "s1-posture", "fake-task-id", "s4-gap-click"],
    sessionLogs: [
      {
        id: "log-1",
        dateIso: "10:00 · 21/12/2026",
        minutes: -5,
        grooveName: "Pop Cơ bản",
        bpm: 250,
      },
    ],
  };

  const result = parseAndSanitizeBackup(JSON.stringify(dirtyPayload));
  assert.equal(result.ok, true);
  if (!result.ok) return;

  assert.deepEqual(result.data.masteryMap, { "pop-basic": "solid" });
  assert.equal(result.data.songs?.length, 2);
  assert.equal(result.data.songs?.[0].title, "Bài Kiểm Thử");
  assert.equal(result.data.songs?.[0].artist, "Chưa rõ ca sĩ");
  assert.equal(result.data.songs?.[0].grooveId, GROOVE_PRESETS[0].id);
  assert.equal(result.data.songs?.[0].bpm, 180);
  assert.equal(result.data.songs?.[0].referenceUrl, "");

  assert.equal(result.data.songs?.[1].grooveId, "bolero-44");
  assert.equal(result.data.songs?.[1].bpm, 40);
  assert.equal(result.data.songs?.[1].referenceUrl, "https://youtube.com/watch?v=test");
  assert.equal(result.data.songs?.[1].status, "learning");

  assert.deepEqual(result.data.completedTaskIds, ["s1-posture", "s4-gap-click"]);
  assert.equal(result.data.sessionLogs?.[0].minutes, 1);
  assert.equal(result.data.sessionLogs?.[0].bpm, 180);
});

test("Storage sanitizers: tự phục hồi an toàn khi localStorage bị hỏng hoặc sai kiểu dữ liệu", () => {
  assert.equal(sanitizeTabId("unknown-tab"), "studio");
  assert.equal(sanitizeTabId("virtual"), "virtual");
  assert.equal(sanitizeTabId("roadmap"), "roadmap");
  assert.equal(sanitizeGrooveId("deleted-groove"), GROOVE_PRESETS[0].id);
  assert.equal(sanitizeGrooveId("bolero-44"), "bolero-44");
  assert.equal(sanitizeBpm("bad-bpm", 88), 88);
  assert.equal(sanitizeBpm(Number.NaN, 88), 88);
  assert.equal(sanitizeBpm(10, 88), 40);
  assert.equal(sanitizeBpm(300, 88), 180);
  assert.equal(sanitizeTierKey("invalid"), "basic");
  assert.equal(sanitizeNotationMode("invalid"), "coro");

  const fallbackMastery = { "pop-basic": "reviewing" as const };
  assert.deepEqual(sanitizeMasteryMap(null, fallbackMastery), fallbackMastery);
  assert.deepEqual(sanitizeMasteryMap(["not-obj"], fallbackMastery), fallbackMastery);

  assert.deepEqual(sanitizeSongs({ not: "array" }, DEFAULT_SONGS), DEFAULT_SONGS);
  const dedupedSongs = sanitizeSongs([
    { id: "dup", title: "Bài 1", keyNote: "—" },
    { id: "dup", title: "Bài 2", keyNote: "Am" },
  ]);
  assert.equal(dedupedSongs.length, 2);
  assert.notEqual(dedupedSongs[0].id, dedupedSongs[1].id);
  assert.equal(dedupedSongs[0].keyNote, "");
  assert.equal(dedupedSongs[1].keyNote, "Am");

  assert.deepEqual(sanitizeCompletedTaskIds("not-array", ["s1-posture"]), ["s1-posture"]);
  assert.deepEqual(sanitizeSessionLogs(null, []), []);
  const clampedLogs = sanitizeSessionLogs([{ minutes: 99999, bpm: Number.POSITIVE_INFINITY }]);
  assert.equal(clampedLogs[0].minutes, 600);
  assert.equal(clampedLogs[0].bpm, 88);
});

test("Virtual Cajon timing engine: chấm chuẩn nhịp ±ms, phân tích chạy/rớt nhịp và lực chạm không gian", () => {
  const targets: ExpectedHitTarget[] = [
    { id: "t1", time: 1.0, step: 0, needsBass: true, needsSnare: false, needsGhost: false, matched: false },
    { id: "t2", time: 1.5, step: 4, needsBass: false, needsSnare: true, needsGhost: false, matched: false },
  ];

  // Đánh Bass chuẩn nhịp (+10ms)
  const perfect = evaluateHitTiming(1.01, "bass", targets);
  assert.equal(perfect.grade, "perfect");
  assert.equal(perfect.offsetMs, 10);
  assert.equal(perfect.matchedTargetId, "t1");

  // Đánh Snare hơi sớm (-55ms)
  const early = evaluateHitTiming(1.445, "snare-l", targets);
  assert.equal(early.grade, "early");
  assert.equal(early.offsetMs, -55);
  assert.equal(early.matchedTargetId, "t2");

  // Đánh Snare hơi trễ (+60ms)
  const late = evaluateHitTiming(1.56, "slap-r", targets);
  assert.equal(late.grade, "late");
  assert.equal(late.offsetMs, 60);

  // Đánh đúng phách nhưng sai vùng (đánh Snare vào phách Bass, hoặc Ghost vào phách Snare)
  const wrongZone = evaluateHitTiming(1.005, "snare-r", targets);
  assert.equal(wrongZone.grade, "wrong-zone");
  assert.equal(wrongZone.matchedTargetId, null);

  const ghostOnSnare = evaluateHitTiming(1.505, "ghost-l", targets);
  assert.equal(ghostOnSnare.grade, "wrong-zone");
  assert.equal(ghostOnSnare.matchedTargetId, null);

  // Hi-Hat Đóng / Pedal Chick khớp chuẩn với bước Ghost (g)
  const ghostTargets: ExpectedHitTarget[] = [
    { id: "g1", time: 3.0, step: 2, needsBass: false, needsSnare: false, needsGhost: true, matched: false },
  ];
  const hhClosedOnGhost = evaluateHitTiming(3.012, "hihat-closed", ghostTargets);
  assert.equal(hhClosedOnGhost.grade, "perfect");
  assert.equal(hhClosedOnGhost.matchedTargetId, "g1");
  markTargetVoiceMatched(ghostTargets[0], "hihat-closed");
  assert.equal(ghostTargets[0].matched, true);

  // Đánh đôi B+S (Disco / Bossa): đánh Bass rồi Snare lệch 8ms đều phải ăn khớp chuẩn
  const dualTargets: ExpectedHitTarget[] = [
    { id: "d1", time: 2.0, step: 4, needsBass: true, needsSnare: true, needsGhost: false, matched: false },
  ];
  const hitBass = evaluateHitTiming(2.002, "bass", dualTargets);
  assert.equal(hitBass.grade, "perfect");
  assert.equal(hitBass.matchedTargetId, "d1");
  markTargetVoiceMatched(dualTargets[0], "bass");
  assert.equal(dualTargets[0].matched, false);

  const hitSnare = evaluateHitTiming(2.01, "snare-l", dualTargets);
  assert.equal(hitSnare.grade, "perfect");
  assert.equal(hitSnare.matchedTargetId, "d1");
  markTargetVoiceMatched(dualTargets[0], "snare-l");
  assert.equal(dualTargets[0].matched, true);

  // Đánh ngoài cửa sổ phách
  const off = evaluateHitTiming(2.5, "bass", targets);
  assert.equal(off.grade, "off");

  // Gợi ý vùng gõ khớp cả tổ hợp B+S (Disco / Bossa)
  assert.deepEqual(
    getSuggestedZonesForCell({ bass: 1, snare: 2, ghost: 0, hand: "L" }),
    ["bass", "snare-l"]
  );
  assert.deepEqual(
    getSuggestedZonesForCell({ bass: 0, snare: 0, ghost: 1, hand: "R" }),
    ["ghost-r"]
  );

  // Phân tích xu hướng tay
  assert.equal(summarizeTimingTendency([10, -5]).tone, "neutral");
  assert.equal(summarizeTimingTendency([-40, -35, -30, -28]).tone, "warning");
  assert.equal(summarizeTimingTendency([30, 35, 40, 28]).tone, "warning");
  assert.equal(summarizeTimingTendency([-8, 5, 10, -4]).tone, "success");

  // Lực gõ theo khoảng cách tâm ô: chạm giữa mạnh hơn chạm mép
  const rect = { left: 0, top: 0, width: 100, height: 100 };
  const centerVel = computeSpatialVelocity(50, 50, rect, 1);
  const cornerVel = computeSpatialVelocity(2, 2, rect, 1);
  assert.ok(centerVel > cornerVel, `Center velocity (${centerVel}) phải lớn hơn corner (${cornerVel})`);
});

test("Video Lessons parser & sanitizer: phân tích link YouTube/Playlist/Drive, đoán điệu Coro và làm sạch backup", () => {
  assert.equal(sanitizeTabId("lessons"), "lessons");

  const ytWatch = parseVideoUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL1234567890abcd");
  assert.equal(ytWatch.ok, true);
  if (ytWatch.ok && !("playlistOnly" in ytWatch)) {
    assert.equal(ytWatch.source, "youtube");
    assert.equal(ytWatch.videoId, "dQw4w9WgXcQ");
    assert.equal(ytWatch.playlistId, "PL1234567890abcd");
  }

  const ytShort = parseVideoUrl("youtu.be/abcdefghijk");
  assert.equal(ytShort.ok, true);
  if (ytShort.ok && !("playlistOnly" in ytShort)) {
    assert.equal(ytShort.source, "youtube");
    assert.equal(ytShort.videoId, "abcdefghijk");
  }

  const ytPlaylist = parseVideoUrl("https://www.youtube.com/playlist?list=PLCoroCajon2026");
  assert.equal(ytPlaylist.ok, true);
  assert.equal("playlistOnly" in ytPlaylist && ytPlaylist.playlistOnly, true);
  assert.equal(extractYouTubePlaylistId("https://www.youtube.com/playlist?list=PLCoroCajon2026"), "PLCoroCajon2026");

  const gdriveFile = parseVideoUrl("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWx/view?usp=sharing");
  assert.equal(gdriveFile.ok, true);
  if (gdriveFile.ok && !("playlistOnly" in gdriveFile)) {
    assert.equal(gdriveFile.source, "gdrive");
    assert.equal(gdriveFile.videoId, "1AbCdEfGhIjKlMnOpQrStUvWx");
  }

  assert.equal(parseVideoUrl("javascript:alert(1)").ok, false);
  assert.equal(parseVideoUrl("https://drive.google.com/drive/folders/1DummyFolderIdExample1234567890").ok, false);

  // Đoán điệu Coro tự động không dấu cho ĐẦY ĐỦ 13 điệu trong GROOVE_PRESETS & chống khớp nhầm từ
  const titleSamples: Array<[string, string]> = [
    ["Buổi 1 - Pop Cơ bản nhập môn", "pop-basic"],
    ["Bài 2 - Quạt chả Ballad đệm hát", "ballad-44"],
    ["Buổi 5 - Điệu Slow Surf Acoustic 4/4", "slow-surf-44"],
    ["Luyện đảo tay Single Stroke 16th", "pop-single-stroke"],
    ["Bài 6: Slow Rock 6/8 & Câu báo", "slow-rock-68"],
    ["Điệu Disco sôi động đi band", "disco-44"],
    ["Thực hành Funky Groove đảo phách", "funky-44"],
    ["Điệu Reggae One Drop hiện đại", "reggae-44"],
    ["Buổi 4 - Học Điệu Bolero chuẩn Coro", "bolero-44"],
    ["Điệu Rumba acoustic phòng trà", "rumba-44"],
    ["Bài tập Cha-cha-cha vui tươi", "chachacha-44"],
    ["Nhịp 3/4 - Điệu Valse trữ tình", "valse-34"],
    ["Chơi cafe acoustic với Bossa Nova", "bossa-nova"],
  ];
  const validGrooveIds = new Set(GROOVE_PRESETS.map((g) => g.id));
  const coveredGrooves = new Set<string>();
  for (const [sampleTitle, expectedId] of titleSamples) {
    const inferred = inferGrooveFromTitle(sampleTitle);
    assert.ok(inferred, `Không nhận diện được điệu từ tiêu đề: ${sampleTitle}`);
    assert.equal(inferred.grooveId, expectedId, `Sai điệu cho tiêu đề: ${sampleTitle}`);
    assert.ok(validGrooveIds.has(inferred.grooveId));
    coveredGrooves.add(inferred.grooveId);
  }
  assert.equal(coveredGrooves.size, GROOVE_PRESETS.length, "Phải phủ đủ 13/13 điệu Coro");
  assert.equal(inferGrooveFromTitle("Vấn đề thường gặp khi giữ cổ tay"), null);

  // Phân tích dán nhiều dòng & chống trùng
  const bulk = parseBulkLessonLines(
    [
      "Bài 1 - Pop Cơ bản | https://youtu.be/11111111111",
      "https://www.youtube.com/watch?v=11111111111",
      "Bài 2 - Bolero trữ tình - https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWx/view",
      "dong-loi-khong-phai-link",
    ].join("\n"),
    "Chặng 1"
  );
  assert.equal(bulk.items.length, 2);
  assert.equal(bulk.items[0].grooveId, "pop-basic");
  assert.equal(bulk.items[1].source, "gdrive");
  assert.equal(bulk.items[1].grooveId, "bolero-44");
  assert.equal(bulk.invalidLines.length, 1);

  assert.equal(formatSecondsClock(0), "00:00");
  assert.equal(formatSecondsClock(134), "02:14");
  assert.equal(formatSecondsClock(3725), "1:02:05");

  // Làm sạch lessons trong backup JSON
  const cleaned = sanitizeLessons([
    {
      id: "l1",
      title: "Bài 1",
      source: "youtube",
      videoId: "dQw4w9WgXcQ",
      url: "javascript:bad()",
      grooveId: "bolero-44",
      bpm: 300,
      completed: true,
      lastPositionSec: 45,
      notes: [
        { id: "n1", timeSec: 12, text: "Giữ cổ tay mềm" },
        { id: "n2", timeSec: -5, text: "   " },
      ],
    },
    { id: "bad", title: "Thiếu ID", videoId: "" },
  ]);
  assert.equal(cleaned.length, 1);
  assert.equal(cleaned[0].url, "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  assert.equal(cleaned[0].bpm, 180);
  assert.equal(cleaned[0].notes.length, 1);

  const backupRes = parseAndSanitizeBackup(JSON.stringify({ lessons: cleaned }));
  assert.equal(backupRes.ok, true);
  if (backupRes.ok) {
    assert.equal(backupRes.data.lessons?.length, 1);
  }

  // Trùng ID, grooveId không hợp lệ & lastPositionSec âm phải được làm sạch an toàn
  const edgeLessons = sanitizeLessons([
    {
      id: "dup-l",
      title: "Bài A",
      source: "youtube",
      videoId: "aaaaaaaaaaa",
      grooveId: "fake-groove",
      bpm: Number.NaN,
      lastPositionSec: -99,
    },
    {
      id: "dup-l",
      title: "Bài B",
      source: "gdrive",
      videoId: "1234567890123456",
      bpm: 96,
      lastPositionSec: 12.8,
    },
  ]);
  assert.equal(edgeLessons.length, 2);
  assert.notEqual(edgeLessons[0].id, edgeLessons[1].id);
  assert.equal(edgeLessons[0].grooveId, undefined);
  assert.equal(edgeLessons[0].bpm, undefined);
  assert.equal(edgeLessons[0].lastPositionSec, 0);
  assert.equal(edgeLessons[1].bpm, 96);
  assert.equal(edgeLessons[1].lastPositionSec, 12);
});

test("CORO_TECHNIQUE_CARDS & CORO_SYLLABUS: kiến thức thế tay, 12 buổi giáo trình, 4 bài cổ tay và Dynamic đi band chuẩn xác", () => {
  const bass = CORO_TECHNIQUE_CARDS.find((c) => c.soundType === "bass");
  const snare = CORO_TECHNIQUE_CARDS.find((c) => c.soundType === "snare");
  const ghost = CORO_TECHNIQUE_CARDS.find((c) => c.soundType === "ghost");
  const tone = CORO_TECHNIQUE_CARDS.find((c) => c.soundType === "tone");
  assert.ok(bass?.zone.includes("1/3 phía trên"));
  assert.ok(snare?.zone.includes("mép trên"));
  assert.ok(snare?.handCue.includes("đốt ngón 2–3"));
  assert.ok(ghost?.zone.includes("góc trên"));
  assert.ok(tone?.zone.includes("gót chân"));

  // Kiểm tra 12 buổi giáo trình chuẩn & 4 bài tập khởi động cổ tay
  assert.equal(CORO_SYLLABUS_SESSIONS.length, 12);
  const validGrooveIds = new Set(GROOVE_PRESETS.map((g) => g.id));
  const sylIds = new Set<string>();
  for (const s of CORO_SYLLABUS_SESSIONS) {
    assert.ok(!sylIds.has(s.id), `Trùng syllabus id: ${s.id}`);
    sylIds.add(s.id);
    assert.ok(validGrooveIds.has(s.drill.grooveId), `Buổi ${s.sessionNumber} dùng grooveId không hợp lệ`);
    assert.ok(s.drill.bpm >= 40 && s.drill.bpm <= 180);
    assert.ok(s.theoryPoints.length >= 2);
  }

  assert.equal(CORO_WARMUP_DRILLS.length, 4);
  for (const d of CORO_WARMUP_DRILLS) {
    assert.equal(d.steps.length, 16);
    assert.ok(d.recommendedBpm >= 40 && d.recommendedBpm <= 140);
  }

  assert.equal(SONG_DYNAMIC_MAP.length, 5);
  assert.equal(LIVE_BAND_TIPS.length, 4);
  assert.deepEqual(sanitizeCompletedSyllabusIds(["syl-01", "syl-01", "bad-id"]), ["syl-01"]);

  // Kiểm tra 14 bài mặc định phủ đủ toàn bộ 13/13 điệu chuẩn (không còn bài sai nhịp 3/4 hay 6/8)
  assert.equal(DEFAULT_SONGS.length, 14);
  const coveredSongGrooves = new Set(DEFAULT_SONGS.map((s) => s.grooveId));
  assert.equal(coveredSongGrooves.size, GROOVE_PRESETS.length);
  const valseSong = DEFAULT_SONGS.find((s) => s.grooveId === "valse-34");
  assert.equal(valseSong?.title, "Em Dạo Này");
  const slowRockSong = DEFAULT_SONGS.find((s) => s.grooveId === "slow-rock-68");
  assert.equal(slowRockSong?.title, "Hạ Trắng");
  assert.equal(slowRockSong?.bpm, 52);
  const slowSurfSong = DEFAULT_SONGS.find((s) => s.grooveId === "slow-surf-44");
  assert.ok(slowSurfSong?.title.includes("Diễm Xưa"));

  // Kiểm tra BPM Slow Rock 6/8 tính đúng theo phách đen chấm (dotted-quarter) và toàn bộ launchOptions hợp lệ
  const slowRockPreset = GROOVE_PRESETS.find((g) => g.id === "slow-rock-68");
  assert.equal(slowRockPreset?.defaultBpm, 54);
  assert.deepEqual(slowRockPreset?.bpmRange, [42, 68]);

  const validWarmupIds = new Set(CORO_WARMUP_DRILLS.map((d) => d.id));
  for (const s of CORO_SYLLABUS_SESSIONS) {
    const wid = s.drill.launchOptions?.warmupDrillId;
    if (wid) {
      assert.ok(validWarmupIds.has(wid), `Buổi ${s.sessionNumber}: warmupDrillId không hợp lệ (${wid})`);
    }
  }
  for (const stage of ROADMAP_STAGES) {
    for (const t of stage.tasks) {
      const wid = t.launchOptions?.warmupDrillId;
      if (wid) {
        assert.ok(validWarmupIds.has(wid), `Task ${t.id}: warmupDrillId không hợp lệ (${wid})`);
      }
    }
  }
  assert.equal(
    CORO_SYLLABUS_SESSIONS.find((s) => s.id === "syl-02")?.drill.launchOptions?.warmupDrillId,
    "drill-subdivision"
  );
  assert.equal(
    CORO_SYLLABUS_SESSIONS.find((s) => s.id === "syl-03")?.drill.launchOptions?.warmupDrillId,
    "drill-paradiddle"
  );
  assert.equal(
    CORO_SYLLABUS_SESSIONS.find((s) => s.id === "syl-07")?.drill.launchOptions?.autoFill3Plus1,
    true
  );
  assert.equal(
    CORO_SYLLABUS_SESSIONS.find((s) => s.id === "syl-12")?.drill.launchOptions?.gapClickEnabled,
    true
  );
});

