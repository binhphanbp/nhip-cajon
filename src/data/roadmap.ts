import type { GrooveTierKey, StudioLaunchOptions } from "../types/cajon";

export interface TechniqueCard {
  id: string;
  symbol: string;
  title: string;
  zone: string;
  handCue: string;
  avoidTip: string;
  soundType: "bass" | "snare" | "ghost" | "tone";
}

export interface RoadmapStage {
  id: string;
  stageNumber: number;
  title: string;
  goal: string;
  tasks: {
    id: string;
    label: string;
    targetGrooveId?: string;
    targetTier?: GrooveTierKey;
    targetBpm?: number;
    launchOptions?: StudioLaunchOptions;
  }[];
}

export const CORO_TECHNIQUE_CARDS: TechniqueCard[] = [
  {
    id: "tech-bass",
    symbol: "B",
    title: "Âm Bass (Trầm\u00A0· Bùm)",
    zone: "Vùng 1/3 phía trên–giữa mặt trống",
    handCue:
      "Khép sát các ngón tay, dùng lực cổ tay vỗ phần nửa trên lòng bàn tay vào vùng 1/3 trên–giữa rồi bật nảy tay ra ngay.",
    avoidTip: "Tránh ấn lì tay vào mặt gỗ hoặc đánh quá thấp gần logo CORO làm âm bị đục và mỏi lưng.",
    soundType: "bass",
  },
  {
    id: "tech-snare",
    symbol: "S",
    title: "Âm Snare / Slap (Cao\u00A0· Chát)",
    zone: "Sát mép trên mặt trống, gần hai góc trên",
    handCue:
      "Thả lỏng cổ tay, các ngón hơi mở tự nhiên và vỗ sát mép trên bằng đốt ngón 2–3 để kích hoạt dây lò xo sắc gọn.",
    avoidTip: "Không gồng cả cánh tay hay đánh bằng cổ tay cứng, rất dễ đau cổ tay sau 15 phút.",
    soundType: "snare",
  },
  {
    id: "tech-ghost",
    symbol: "g",
    title: "Âm Ghost / Hi-Hat (Lót\u00A0· tíc)",
    zone: "Hai góc trên cùng sát mép (lực chạm nhẹ)",
    handCue:
      "Chạm phần thịt đầu ngón tay rất khẽ xuống mặt trống (< 30% lực của Snare) để mô phỏng tiếng Hi-Hat và lấp khoảng trống.",
    avoidTip: "Không đánh Ghost note to ngang Snare, sẽ làm mất điểm nhấn và nghe bị rối.",
    soundType: "ghost",
  },
  {
    id: "tech-tone",
    symbol: "T",
    title: "Open Tone & Bịt gót (Heel)",
    zone: "Giữa–trên không dây & nửa dưới đặt gót chân",
    handCue:
      "Vỗ nhẹ vùng giữa–trên lấy âm gỗ mộc ấm cho Bolero/Fill; khi đi band có thể đặt nhẹ gót chân vào nửa dưới để đổi cao độ Bass.",
    avoidTip: "Không dùng gót chân đè cứng liên tục trong đoạn Verse chậm khiến tiếng Bass mất độ sâu.",
    soundType: "tone",
  },
];

export const ROADMAP_STAGES: RoadmapStage[] = [
  {
    id: "stage-1",
    stageNumber: 1,
    title: "Chặng 1 · Thế tay chuẩn, Chia phách & 3 điệu cốt lõi",
    goal: "Chỉnh lại tư thế ngồi, lực cổ tay và nhớ chắc nhịp 4/4, 6/8 để giữ đều không bị mỏi tay.",
    tasks: [
      {
        id: "s1-posture",
        label: "Ngồi thẳng lưng nghiêng 10–15°, hai chân kẹp vững thùng và khởi động cổ tay 3 phút (Liên 1–2–4).",
        targetGrooveId: "pop-basic",
        targetTier: "basic",
        targetBpm: 72,
        launchOptions: { warmupDrillId: "drill-subdivision" },
      },
      {
        id: "s1-pop",
        label: "Đánh trơn tru Pop Cơ bản ở 88 BPM trong 2 phút liên tục với Click.",
        targetGrooveId: "pop-basic",
        targetTier: "basic",
        targetBpm: 88,
      },
      {
        id: "s1-ballad",
        label: "Ôn chắc Ballad & Slow Surf 4/4 ở 64–68 BPM, đếm thầm đủ 8 nốt móc đơn không chạy nhịp.",
        targetGrooveId: "slow-surf-44",
        targetTier: "basic",
        targetBpm: 66,
      },
      {
        id: "s1-slowrock",
        label: "Giữ nhịp Slow Rock 6/8 ở 54 BPM phách kép đều 6 tiếng 1-2-3 · 4-5-6 (áp dụng Hạ Trắng, Nhỏ Ơi).",
        targetGrooveId: "slow-rock-68",
        targetTier: "basic",
        targetBpm: 54,
      },
    ],
  },
  {
    id: "stage-2",
    stageNumber: 2,
    title: "Chặng 2 · Cổ tay Rudiments, Ghost Note & Câu báo",
    goal: "Không còn đánh trơ khung cơ bản; biết lót tay R-L mượt mà và báo chuyển đoạn vào điệp khúc gọn gàng.",
    tasks: [
      {
        id: "s2-single-stroke",
        label: "Chạy đều Single Stroke (R-L-R-L) ở 80–89 BPM mà cổ tay vẫn mềm, Ghost note dưới 30% lực.",
        targetGrooveId: "pop-single-stroke",
        targetTier: "variation",
        targetBpm: 84,
      },
      {
        id: "s2-pop-var",
        label: "Bật chế độ 3 ô nhịp + 1 câu báo (Fill-in) trên điệu Pop mà rơi đúng tay Phải về Bass phách 1.",
        targetGrooveId: "pop-basic",
        targetTier: "variation",
        targetBpm: 92,
        launchOptions: { autoFill3Plus1: true },
      },
      {
        id: "s2-mute-check",
        label: "Tắt tiếng Cajon mẫu (chỉ nghe Click) đánh đúng 8 ô nhịp không sai vị trí Snare 2 và 4.",
        targetGrooveId: "pop-basic",
        targetTier: "variation",
        targetBpm: 88,
        launchOptions: { cajonEnabled: false },
      },
    ],
  },
  {
    id: "stage-3",
    stageNumber: 3,
    title: "Chặng 3 · Mở rộng 13 thể loại & Ghép bài hát thật",
    goal: "Đánh được từ 6–10 bài hát thuộc nhiều thể loại cùng nhạc gốc YouTube / MP3.",
    tasks: [
      {
        id: "s3-bolero-rumba",
        label: "Ôn chắc Bolero (78 BPM), Rumba (82 BPM) và Valse 3/4 (Em Dạo Này) để đệm nhạc trữ tình / indie.",
        targetGrooveId: "bolero-44",
        targetTier: "variation",
        targetBpm: 78,
      },
      {
        id: "s3-upbeat",
        label: "Đánh vững Disco (110 BPM), Funky (100 BPM) và Reggae One Drop (74 BPM) cho bài sôi động / chill.",
        targetGrooveId: "reggae-44",
        targetTier: "basic",
        targetBpm: 74,
      },
      {
        id: "s3-songs",
        label: "Ghi âm lại bản thân đánh trọn 1 bài hát từ Intro tới Ending cùng nhạc nền và tự soi lỗi nhịp.",
      },
    ],
  },
  {
    id: "stage-4",
    stageNumber: 4,
    title: "Chặng 4 · Cứng tay sẵn sàng đi diễn với Band Acoustic",
    goal: "Đồng hồ nhịp nội tâm vững vàng, kiểm soát Dynamic 5 đoạn và tương tác ánh mắt tốt với Guitar/Vocal.",
    tasks: [
      {
        id: "s4-gap-click",
        label: "Vượt bài tập Gap Click (3 ô nhịp có Click, tắt 1 ô nhịp) mà về lại phách 1 khớp khít.",
        targetGrooveId: "pop-basic",
        targetTier: "variation",
        targetBpm: 92,
        launchOptions: { gapClickEnabled: true },
      },
      {
        id: "s4-dynamic",
        label: "Kiểm soát Dynamic 5 đoạn: Intro 25% → Verse 45% → Pre 68% → Chorus 95% → Outro hạ dần.",
        targetGrooveId: "ballad-44",
        targetTier: "variation",
        targetBpm: 67,
      },
      {
        id: "s4-band-mode",
        label: "Bật chế độ Đệm Guitar mẫu đúng giọng trong Phòng tập, giữ chắc 12 ô nhịp không rush/drag.",
        targetGrooveId: "pop-basic",
        targetTier: "variation",
        targetBpm: 94,
        launchOptions: { guitarEnabled: true },
      },
      {
        id: "s4-setlist",
        label: "Hoàn thành ít nhất 5 bài ở trạng thái 'Chắc tay đi band' trong Sổ bài hát cá nhân.",
      },
    ],
  },
];
