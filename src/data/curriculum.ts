import type { GrooveTierKey, StepCell, StudioLaunchOptions } from "../types/cajon";

export interface CoroWarmupDrill {
  id: string;
  name: string;
  shortLabel: string;
  recommendedBpm: number;
  goal: string;
  stickingHint: string;
  steps: StepCell[];
}

export interface CoroSyllabusSession {
  id: string;
  sessionNumber: number;
  part: "part-1" | "part-2" | "part-3" | "part-4";
  partLabel: string;
  title: string;
  durationMin: number;
  summary: string;
  theoryPoints: string[];
  commonMistake: string;
  drill: {
    grooveId: string;
    tier: GrooveTierKey;
    bpm: number;
    label: string;
    launchOptions?: StudioLaunchOptions;
  };
}

export interface SongDynamicSection {
  id: string;
  name: string;
  energyPct: number;
  cajonRole: string;
  handCue: string;
}

export interface LiveBandTip {
  id: string;
  title: string;
  detail: string;
}

function buildDrillSteps(
  defs: Array<{ b?: 0 | 1 | 2; s?: 0 | 1 | 2; g?: 0 | 1; h: "R" | "L" | "" }>
): StepCell[] {
  return defs.map((d) => ({
    bass: d.b ?? 0,
    snare: d.s ?? 0,
    ghost: d.g ?? 0,
    hand: d.h,
  }));
}

/**
 * 4 bài khởi động cổ tay & chia phách chuẩn giáo trình Coro Cajon (nạp thẳng lên lưới 16 bước).
 */
export const CORO_WARMUP_DRILLS: CoroWarmupDrill[] = [
  {
    id: "drill-subdivision",
    name: "Chia phách Liên 1–2–4 (1 e & a)",
    shortLabel: "Liên 1–2–4",
    recommendedBpm: 72,
    goal: "Cảm nhận chính xác 4 nốt kép trong 1 phách, nhấn rõ đầu phách 1–2–3–4 và lót đều e–&–a.",
    stickingHint: "R L R L liên tục · Phách 1 & 3 Bass, phách 2 & 4 Snare, các nốt e-&-a chạm Ghost thật nhẹ.",
    steps: buildDrillSteps([
      { b: 2, h: "R" },
      { g: 1, h: "L" },
      { g: 1, h: "R" },
      { g: 1, h: "L" },
      { s: 2, h: "R" },
      { g: 1, h: "L" },
      { g: 1, h: "R" },
      { g: 1, h: "L" },
      { b: 2, h: "R" },
      { g: 1, h: "L" },
      { g: 1, h: "R" },
      { g: 1, h: "L" },
      { s: 2, h: "R" },
      { g: 1, h: "L" },
      { g: 1, h: "R" },
      { g: 1, h: "L" },
    ]),
  },
  {
    id: "drill-single-stroke",
    name: "Single Stroke (R - L - R - L)",
    shortLabel: "Single R-L",
    recommendedBpm: 80,
    goal: "Làm đều lực giữa tay thuận và tay yếu, thả lỏng cổ tay đánh luân phiên không bị dấp dính.",
    stickingHint: "R L R L đều nhau, giữ tiếng hai tay cân bằng 100%, không để tay phải to gấp đôi tay trái.",
    steps: buildDrillSteps([
      { s: 2, h: "R" },
      { g: 1, h: "L" },
      { s: 1, h: "R" },
      { g: 1, h: "L" },
      { s: 2, h: "R" },
      { g: 1, h: "L" },
      { s: 1, h: "R" },
      { g: 1, h: "L" },
      { s: 2, h: "R" },
      { g: 1, h: "L" },
      { s: 1, h: "R" },
      { g: 1, h: "L" },
      { s: 2, h: "R" },
      { g: 1, h: "L" },
      { s: 1, h: "R" },
      { g: 1, h: "L" },
    ]),
  },
  {
    id: "drill-double-stroke",
    name: "Double Stroke (R R - L L)",
    shortLabel: "Double R-R-L-L",
    recommendedBpm: 76,
    goal: "Tập độ nảy cổ tay hai tiếng liên tiếp trên cùng một tay để đánh câu báo nhanh mà không gồng.",
    stickingHint: "R R L L · Tiếng thứ hai bật nhờ độ nảy cổ tay và đầu ngón tay, không giơ cả cẳng tay lên.",
    steps: buildDrillSteps([
      { b: 2, h: "R" },
      { g: 1, h: "R" },
      { s: 2, h: "L" },
      { g: 1, h: "L" },
      { b: 2, h: "R" },
      { g: 1, h: "R" },
      { s: 2, h: "L" },
      { g: 1, h: "L" },
      { b: 2, h: "R" },
      { g: 1, h: "R" },
      { s: 2, h: "L" },
      { g: 1, h: "L" },
      { s: 2, h: "R" },
      { s: 1, h: "R" },
      { s: 2, h: "L" },
      { s: 1, h: "L" },
    ]),
  },
  {
    id: "drill-paradiddle",
    name: "Paradiddle (R L R R · L R L L)",
    shortLabel: "Paradiddle",
    recommendedBpm: 74,
    goal: "Kỹ thuật đảo tay kinh điển giúp chuyển từ tay Phải sang tay Trái mượt mà khi báo trống sang điệp khúc.",
    stickingHint: "R(nhấn) L R R · L(nhấn) R L L · Giữ 2 tiếng kép (R R / L L) nhỏ gọn hơn tiếng nhấn đầu phách.",
    steps: buildDrillSteps([
      { b: 2, h: "R" },
      { g: 1, h: "L" },
      { g: 1, h: "R" },
      { g: 1, h: "R" },
      { s: 2, h: "L" },
      { g: 1, h: "R" },
      { g: 1, h: "L" },
      { g: 1, h: "L" },
      { b: 2, h: "R" },
      { g: 1, h: "L" },
      { g: 1, h: "R" },
      { g: 1, h: "R" },
      { s: 2, h: "L" },
      { g: 1, h: "R" },
      { g: 1, h: "L" },
      { g: 1, h: "L" },
    ]),
  },
];

/**
 * Khung giáo trình chuẩn 12 buổi theo phương pháp Coro Cajon (từ nền tảng đến đi diễn với Band Acoustic).
 */
export const CORO_SYLLABUS_SESSIONS: CoroSyllabusSession[] = [
  {
    id: "syl-01",
    sessionNumber: 1,
    part: "part-1",
    partLabel: "Học phần 1 · Nhạc lý & Thế tay chuẩn",
    title: "Tư thế ngồi, lực cổ tay & 4 âm cốt lõi Coro Cajon",
    durationMin: 15,
    summary:
      "Chỉnh lại dáng ngồi và đúng điểm chạm trên nửa trên mặt trống để ra tiếng Bass dày, Snare sắc gọn mà không đau cổ tay.",
    theoryPoints: [
      "Ngồi thẳng lưng, hai chân mở chữ V kẹp chắc thùng trống; nghiêng nhẹ người 10–15° để tay tới vùng 1/3 trên–giữa tự nhiên.",
      "Bass (B): chụm ngón tay, vỗ vùng 1/3 trên–giữa rồi bật nảy tay ra ngay. Snare (S): thả lỏng cổ tay, dùng đốt ngón 2–3 vỗ sát mép trên.",
      "Ghost / Hi-Hat (g): chạm cực khẽ phần thịt đầu ngón tay ở hai góc trên (< 30% lực). Open Tone: vỗ gỗ ấm vùng giữa-trên không dây.",
    ],
    commonMistake:
      "Đánh Bass quá thấp xuống gần logo CORO làm mỏi lưng và bẹt tiếng, hoặc gồng cứng cả cẳng tay khi đánh Snare.",
    drill: {
      grooveId: "pop-basic",
      tier: "basic",
      bpm: 76,
      label: "Tập tách 3 âm B–S–g (76 BPM)",
    },
  },
  {
    id: "syl-02",
    sessionNumber: 2,
    part: "part-1",
    partLabel: "Học phần 1 · Nhạc lý & Thế tay chuẩn",
    title: "Nhạc lý chia phách: Liên 1 · Liên 2 · Liên 4 (1 e & a)",
    durationMin: 15,
    summary:
      "Hiểu gốc rễ cách đếm nhịp 4/4, giá trị nốt đen, móc đơn, móc kép và kỹ thuật bỏ nốt (bỏ e, bỏ &, bỏ a) để đọc mọi tiết tấu.",
    theoryPoints: [
      "Liên 1 (Nốt đen): 1 · 2 · 3 · 4 (mỗi phách Click 1 tiếng). Liên 2 (Nốt đơn): 1 & 2 & 3 & 4 & (mỗi phách 2 tiếng đều nhau).",
      "Liên 4 (Nốt kép): 1 e & a · 2 e & a · 3 e & a · 4 e & a (16 bước trong 1 ô nhịp 4/4 — chính là lưới 16 ô trong Phòng tập).",
      "Mọi điệu Pop, Funky, Bolero đều hình thành từ việc chọn giữ hoặc bỏ các vị trí e, &, a trong chùm Liên 4.",
    ],
    commonMistake:
      "Chỉ học vẹt tay theo cảm tính mà không đếm miệng 1-e-&-a, dẫn đến đánh nhanh dần (rush) hoặc hụt nhịp khi ghép bài lạ.",
    drill: {
      grooveId: "pop-basic",
      tier: "basic",
      bpm: 72,
      label: "Nạp lưới Liên 1–2–4 (72 BPM)",
      launchOptions: { warmupDrillId: "drill-subdivision" },
    },
  },
  {
    id: "syl-03",
    sessionNumber: 3,
    part: "part-1",
    partLabel: "Học phần 1 · Nhạc lý & Thế tay chuẩn",
    title: "Luyện cổ tay Hand Control: Single · Double · Paradiddle",
    durationMin: 15,
    summary:
      "Rèn sự cân bằng giữa tay Phải và tay Trái, đồng thời tách bạch rành mạch giữa tiếng nhấn (Accent) và tiếng lót (Ghost note).",
    theoryPoints: [
      "Single Stroke (R L R L): tập 3 phút mỗi buổi ở 70–90 BPM, kiểm soát hai tay đều âm lượng và khoảng cách thời gian.",
      "Double Stroke (R R L L) & Paradiddle (R L R R · L R L L): mở khoá độ linh hoạt cổ tay để đánh câu báo 16th không bị vấp.",
      "Bài tập Dynamic: giữ tiếng nhấn to gấp 3 lần tiếng Ghost note để điệu trống có chiều sâu và độ nảy.",
    ],
    commonMistake:
      "Đánh mọi tiếng đều to như nhau (phẳng lì) khiến nhịp nghe rối, cứng và nhanh mỏi cổ tay sau 2 bài hát.",
    drill: {
      grooveId: "pop-basic",
      tier: "basic",
      bpm: 74,
      label: "Nạp bài Paradiddle (74 BPM)",
      launchOptions: { warmupDrillId: "drill-paradiddle" },
    },
  },
  {
    id: "syl-04",
    sessionNumber: 4,
    part: "part-2",
    partLabel: "Học phần 2 · Nhóm điệu đệm hát quốc dân",
    title: "Điệu Pop Cơ bản (8-beat) & Biến thể vào điệp khúc",
    durationMin: 20,
    summary:
      "Làm chủ khung B - S - B B - S đệm được ngay 60% ca khúc nhạc trẻ, sau đó thêm Ghost note để đẩy cao trào điệp khúc.",
    theoryPoints: [
      "Khung gốc: Bass phách 1, Snare phách 2, Bass đôi phách 3 & 3-và, Snare phách 4. Giữ chắc hai cú Snare ở 2 và 4.",
      "Khi sang điệp khúc (Chorus), thêm Ghost note lót đều giữa các phách để tiếng trống đầy đặn tương đương Hi-Hat bộ trống Jazz.",
      "Áp dụng thực tế ngay trên bài 'Nơi Này Có Anh' (92 BPM) và 'Một Nhà' (94 BPM).",
    ],
    commonMistake:
      "Đánh hai tiếng Bass ở phách 3 và 3-và bị dính chùm quá sát nhau thay vì chia đúng nửa phách.",
    drill: {
      grooveId: "pop-basic",
      tier: "variation",
      bpm: 92,
      label: "Tập Pop Biến thể (92 BPM)",
    },
  },
  {
    id: "syl-05",
    sessionNumber: 5,
    part: "part-2",
    partLabel: "Học phần 2 · Nhóm điệu đệm hát quốc dân",
    title: "Điệu Ballad 4/4 & Slow Surf Acoustic cho nhạc chậm",
    durationMin: 20,
    summary:
      "Kiểm soát tốc độ chậm (60–75 BPM) không bị vội nhịp, phân biệt rành mạch Ballad Pop với Slow Surf mộc cho nhạc Trịnh & cafe.",
    theoryPoints: [
      "Ballad 4/4: nhấn gọn Bass ở 1, 2-và và 3-và, tạo khoảng thở để tiếng piano/guitar và giọng hát nổi lên.",
      "Slow Surf 4/4: giữ dòng chảy 8 nốt móc đơn êm đều, Bass nhẹ nhàng ở 1 và 3-và — chuẩn xác cho nhạc Trịnh nhịp 4/4 như 'Diễm Xưa'.",
      "Nhịp càng chậm càng dễ chạy nhịp (rush): hãy đếm nhỏ nốt móc đơn '1 và 2 và 3 và 4 và' trong đầu.",
    ],
    commonMistake:
      "Đánh điệu chậm mà không chia nhỏ nốt 'và' trong đầu, khiến khoảng nghỉ dài bị rút ngắn và đẩy nhanh tốc độ của cả band.",
    drill: {
      grooveId: "slow-surf-44",
      tier: "basic",
      bpm: 64,
      label: "Tập Slow Surf 4/4 (64 BPM)",
    },
  },
  {
    id: "syl-06",
    sessionNumber: 6,
    part: "part-2",
    partLabel: "Học phần 2 · Nhóm điệu đệm hát quốc dân",
    title: "Điệu Pop Single Stroke 16th (Chạy tay liên tục R-L-R-L)",
    durationMin: 20,
    summary:
      "Kỹ thuật đặc trưng của phong cách đệm Cajon hiện đại: giữ guồng 16 nốt liên tục tạo cảm giác như vừa đánh trống vừa lắc Shaker.",
    theoryPoints: [
      "Tay Phải (R) đi chuyển trục dọc giữa Bass (1/3 trên–giữa) và Snare (mép trên) ở các vị trí chẵn.",
      "Tay Trái (L) bám sát mép trên lướt các nốt Ghost rất mảnh ở các vị trí lẻ (e, a) tạo mạch shaker đều tăm tắp.",
      "Luyện chậm từ 72 BPM kèm bật Speed Trainer (+2 BPM mỗi 4 ô) lên tới 90 BPM.",
    ],
    commonMistake:
      "Quên giữ cổ tay Phải mềm khi di chuyển lên xuống giữa vùng Bass và Snare làm ngắt quãng mạch 16th.",
    drill: {
      grooveId: "pop-single-stroke",
      tier: "variation",
      bpm: 86,
      label: "Tập Single Stroke 16th (86 BPM)",
    },
  },
  {
    id: "syl-07",
    sessionNumber: 7,
    part: "part-2",
    partLabel: "Học phần 2 · Nhóm điệu đệm hát quốc dân",
    title: "Câu báo (Fill-in) 1–2–4 phách & Kỹ thuật về Phách 1",
    durationMin: 20,
    summary:
      "Tự tin báo chuyển từ Verse sang Chorus ở cuối ô nhịp thứ 4 hoặc thứ 8 mà không làm rớt nhịp hay lệch phách 1.",
    theoryPoints: [
      "Câu báo ngắn (1 phách — phách 4): dùng khi chuyển câu trong đoạn lời, gọn gàng không phá mạch hát.",
      "Câu báo vừa (2 phách — phách 3 & 4): dùng chuẩn nhất khi báo hiệu cả band bung vào điệp khúc.",
      "Quy tắc sống còn: kết thúc câu báo PHẢI rơi đúng tay Phải xuống Bass phách 1 của ô nhịp mới — bật chế độ 'Tự ghép 3 ô + 1 Câu báo' để luyện phản xạ.",
    ],
    commonMistake:
      "Đánh câu báo quá dài hoặc tham nhiều tiếng phức tạp dẫn đến quên mất vị trí phách 1, khiến Guitar và ca sĩ bị khựng.",
    drill: {
      grooveId: "pop-basic",
      tier: "variation",
      bpm: 88,
      label: "Bật sẵn 3 ô + 1 Câu báo (88 BPM)",
      launchOptions: { autoFill3Plus1: true },
    },
  },
  {
    id: "syl-08",
    sessionNumber: 8,
    part: "part-3",
    partLabel: "Học phần 3 · Nhịp 6/8, 3/4 & Thể loại mở rộng",
    title: "Nhịp lẻ sóng lượn: Slow Rock 6/8 & Valse 3/4",
    durationMin: 20,
    summary:
      "Phân biệt rành mạch cảm giác 6/8 (2 nhóm 3: 1-2-3 · 4-5-6) với 3/4 Valse (1-2-3: Bùm - Chát - Chát) để không bao giờ đánh nhầm điệu.",
    theoryPoints: [
      "Slow Rock 6/8: trọng tâm ở phách 1 (Bass) và phách 4 (Snare), các phách 2–3 và 5–6 lót nhẹ tạo sóng (áp dụng: Hạ Trắng, Thành Phố Buồn, Nhỏ Ơi).",
      "Valse 3/4: 1 ô nhịp có đúng 3 phách 'Bùm - Chát - Chát', trong đó phách 2 và 3 đánh nhẹ hơn phách 1 (áp dụng: Em Dạo Này, Bụi Phấn).",
      "Đổi nhịp giữa 4/4, 3/4 và 6/8 ngay trong Phòng tập để tai quen chuyển đổi khuôn đếm tức thì.",
    ],
    commonMistake:
      "Nhầm các bài 4/4 chậm (như Nhật Ký Của Mẹ, Diễm Xưa) sang nhịp 3/4 hoặc 6/8 vì không đếm đủ chu kỳ 4 phách của ô nhịp.",
    drill: {
      grooveId: "slow-rock-68",
      tier: "basic",
      bpm: 54,
      label: "Tập Slow Rock 6/8 (54 BPM)",
    },
  },
  {
    id: "syl-09",
    sessionNumber: 9,
    part: "part-3",
    partLabel: "Học phần 3 · Nhịp 6/8, 3/4 & Thể loại mở rộng",
    title: "Bolero trữ tình Việt Nam, Rumba Acoustic & Cha-cha-cha",
    durationMin: 20,
    summary:
      "Bộ 3 điệu quen thuộc nhất ở các buổi giao lưu, phòng trà và tiệc gia đình — nắm chắc đặc trưng Bass và cụm nhấn của từng điệu.",
    theoryPoints: [
      "Bolero 4/4: linh hồn nằm ở cụm nhấn phách 2 ('chách-tíc-chách') và cặp Bass luân phiên phách 3–4 khớp ngón cái đàn Guitar.",
      "Rumba 4/4: điểm rơi bồng bềnh ở Bass 2-và và 3-và, tốc độ 80–96 BPM rất hợp đệm hát mộc ngoài trời.",
      "Cha-cha-cha 4/4: dứt khoát cặp Snare 'Cha-cha' ở phách 4 & 4-và kéo thẳng về Bass phách 1.",
    ],
    commonMistake:
      "Đánh Bolero quá mạnh và cứng giống Pop thay vì giữ cụm phách 2 mềm mại, lơi nhẹ.",
    drill: {
      grooveId: "bolero-44",
      tier: "variation",
      bpm: 76,
      label: "Tập Bolero chuẩn VN (76 BPM)",
    },
  },
  {
    id: "syl-10",
    sessionNumber: 10,
    part: "part-3",
    partLabel: "Học phần 3 · Nhịp 6/8, 3/4 & Thể loại mở rộng",
    title: "Sôi động & Hiện đại: Disco · Funky · Reggae · Bossa Nova",
    durationMin: 25,
    summary:
      "Nâng trình độ với 4 sắc thái tương phản mạnh cho show acoustic sôi động và cafe chill sang trọng.",
    theoryPoints: [
      "Disco (4 Bass đều sàn): đánh đồng thời tay Phải (Bass) + tay Trái (Snare) ở phách 2 và 4, tốc độ 110–128 BPM.",
      "Funky & Bossa Nova: tách bạch hai tay (độc lập Bass và Snare/Clave), dùng Slap góc trên sắc gọn.",
      "Reggae One Drop: đặc sản bỏ trống Bass ở phách 1, dồn Bass + Snare vào đúng phách 3 tạo chất lơi thư giãn.",
    ],
    commonMistake:
      "Trong Disco/Bossa bị gõ hai tay không trùng khít (bị tách thành tiếng 'flam' đôi) ở các bước đánh đồng thời B+S.",
    drill: {
      grooveId: "reggae-44",
      tier: "basic",
      bpm: 76,
      label: "Tập Reggae One Drop (76 BPM)",
    },
  },
  {
    id: "syl-11",
    sessionNumber: 11,
    part: "part-4",
    partLabel: "Học phần 4 · Ứng dụng thực chiến & Đi Band",
    title: "Bố cục bài hát & Kiểm soát Dynamic 5 đoạn (Intro → Outro)",
    durationMin: 20,
    summary:
      "Sự khác biệt lớn nhất giữa người mới tập và người đánh band chuyên nghiệp nằm ở khả năng điều khiển to–nhỏ theo từng đoạn bài.",
    theoryPoints: [
      "Intro & Verse 1: có thể nghỉ hẳn hoặc chỉ gõ nhẹ đầu ngón tay / vỗ hông gỗ (~30–40% lực) để ca sĩ kể chuyện.",
      "Pre-Chorus: mở dần biên độ tay lên 65%, chuẩn bị câu báo 2 phách kéo năng lượng cả band lên.",
      "Chorus (Điệp khúc): bung tròn tiếng Bass và Snare 90–100%, giữ đều không tăng tốc; sang Outro hạ dần lực và khớp cái kết với Guitar.",
    ],
    commonMistake:
      "Vào bài đã đánh 100% công suất từ câu hát đầu tiên khiến điệp khúc không còn không gian để bùng nổ và làm át giọng ca sĩ.",
    drill: {
      grooveId: "ballad-44",
      tier: "variation",
      bpm: 67,
      label: "Luyện Dynamic với Ballad (67 BPM)",
    },
  },
  {
    id: "syl-12",
    sessionNumber: 12,
    part: "part-4",
    partLabel: "Học phần 4 · Ứng dụng thực chiến & Đi Band",
    title: "Thực chiến đi Band Acoustic: Gap Click, Ghép nhạc & Sân khấu",
    durationMin: 25,
    summary:
      "Xây đồng hồ nhịp bên trong vững vàng không phụ thuộc Metronome và phối hợp ăn ý với Guitar, Bass, Vocal ngoài đời thật.",
    theoryPoints: [
      "Luyện Gap Click (3 ô có Click, 1 ô tắt): nếu về lại phách 1 khớp khít tức là đồng hồ nội tâm đã sẵn sàng cầm trịch cả band.",
      "Khi đánh sống không có Click: luôn bám tiếng dây trầm (ngón cái) của Guitar / tiếng Bass làm mỏ neo phách 1, đừng chạy theo nhịp ngân của ca sĩ.",
      "Với trống Coro S-Series cửa trước: hướng lỗ thoát âm phía trước ra phía khán giả (hoặc đặt micro cách cửa hơi 15–20 cm hơi chếch góc) để Bass đầy mà không bị ù.",
    ],
    commonMistake:
      "Cắm mặt nhìn xuống mặt trống suốt bài, không giao tiếp bằng ánh mắt với tay Guitar ở đoạn chuyển nhịp, ngắt nhạc (break) và kết bài.",
    drill: {
      grooveId: "pop-basic",
      tier: "variation",
      bpm: 92,
      label: "Bật sẵn Gap Click 3-1 (92 BPM)",
      launchOptions: { gapClickEnabled: true },
    },
  },
];

export const SONG_DYNAMIC_MAP: SongDynamicSection[] = [
  {
    id: "dyn-intro",
    name: "Intro",
    energyPct: 25,
    cajonRole: "Mở không gian",
    handCue: "Nghỉ trống 4 ô đầu hoặc gõ nhẹ hông gỗ / Ghost đầu ngón tay giữ mạch.",
  },
  {
    id: "dyn-verse",
    name: "Verse (Lời)",
    energyPct: 45,
    cajonRole: "Nâng giọng hát",
    handCue: "Đánh Mẫu gốc gọn sạch ~40% lực, không chèn nhiều Fill làm phân tâm lời hát.",
  },
  {
    id: "dyn-pre",
    name: "Pre-Chorus",
    energyPct: 68,
    cajonRole: "Đẩy cảm xúc",
    handCue: "Thêm Ghost note đều tay, tăng dần lực và báo 2 phách ở ô nhịp cuối.",
  },
  {
    id: "dyn-chorus",
    name: "Chorus (Điệp khúc)",
    energyPct: 95,
    cajonRole: "Bung năng lượng",
    handCue: "Đánh Biến thể đủ lực 90–100%, Bass tròn chắc và Snare đanh, giữ nguyên BPM không vội.",
  },
  {
    id: "dyn-outro",
    name: "Outro (Kết)",
    energyPct: 30,
    cajonRole: "Hạ nhiệt & Chốt",
    handCue: "Thu nhỏ lực dần, nhìn mắt Guitar để chậm đều (ritardando) và chốt 1 tiếng Bass gọn.",
  },
];

export const LIVE_BAND_TIPS: LiveBandTip[] = [
  {
    id: "band-anchor",
    title: "Bám tay Guitar / Bass, không đuổi theo lời hát",
    detail:
      "Ca sĩ thường hát lơi nhịp để lấy cảm xúc. Hãy lấy phách chuyển hợp âm của Guitar làm chuẩn phách 1 để cả band luôn chắc chắn.",
  },
  {
    id: "band-fill",
    title: "Câu báo ít nhưng đắt, đúng vị trí cuối chu kỳ 4 hoặc 8 ô",
    detail:
      "Chỉ báo khi sắp chuyển đoạn (Verse → Chorus). Một câu báo 2 phách sạch gọn luôn chuyên nghiệp hơn câu báo 4 phách bị vấp.",
  },
  {
    id: "band-eye",
    title: "Giao tiếp ánh mắt ở đoạn ngắt (Break) & Kết bài",
    detail:
      "Luôn ngẩng mặt nhìn Guitar và Vocal ở 2 ô cuối trước điệp khúc hoặc đoạn kết để đồng loạt dừng hoặc vào lại đúng 1 nhịp.",
  },
  {
    id: "band-mic",
    title: "Tối ưu âm học trống Coro S-Series khi diễn quán",
    detail:
      "Lỗ thoát âm cửa trước S-Series phóng Bass thẳng ra trước: không đặt vật cản trước chân trống; nếu thu mic, đặt cách mặt trống 15–20 cm hơi chếch lên phía trên.",
  },
];
