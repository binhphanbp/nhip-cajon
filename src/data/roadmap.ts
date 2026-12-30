export interface TechniqueCard {
  id: string;
  symbol: string;
  title: string;
  zone: string;
  handCue: string;
  avoidTip: string;
  soundType: "bass" | "snare" | "ghost";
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
    targetBpm?: number;
  }[];
}

export const CORO_TECHNIQUE_CARDS: TechniqueCard[] = [
  {
    id: "tech-bass",
    symbol: "B",
    title: "Âm Bass (Trầm\u00A0· Bùm)",
    zone: "Vùng 1/3 phía trên, chính giữa mặt trống",
    handCue: "Khép nhẹ các ngón tay, đánh bằng phần nửa trên lòng bàn tay rồi nảy nhẹ ra để mặt trống rung tự nhiên.",
    avoidTip: "Tránh ấn lì tay vào mặt gỗ vì sẽ làm âm Bass bị tịt và đục.",
    soundType: "bass",
  },
  {
    id: "tech-snare",
    symbol: "S",
    title: "Âm Snare / Slap (Cao\u00A0· Chát)",
    zone: "Sát mép trên mặt trống, gần hai góc trên",
    handCue: "Thả lỏng cổ tay, các ngón hơi mở tự nhiên và vỗ sát mép trên bằng đốt 1–2 ngón tay tạo tiếng rè dây lò xo sắc gọn.",
    avoidTip: "Không gồng cả cánh tay hay đánh bằng cổ tay cứng, rất dễ đau cổ tay sau 15 phút.",
    soundType: "snare",
  },
  {
    id: "tech-ghost",
    symbol: "g",
    title: "Âm Ghost / Hi-Hat (Lót\u00A0· tíc)",
    zone: "Hai góc trên cùng sát mép (lực chạm nhẹ)",
    handCue: "Chạm đầu ngón tay rất khẽ xuống mặt trống (< 30% lực của Snare) để mô phỏng tiếng Hi-Hat và lấp khoảng trống giữa các phách.",
    avoidTip: "Không đánh Ghost note to ngang Snare, sẽ làm mất điểm nhấn và nghe bị rối.",
    soundType: "ghost",
  },
];

export const ROADMAP_STAGES: RoadmapStage[] = [
  {
    id: "stage-1",
    stageNumber: 1,
    title: "Chặng 1 · Đánh thức cảm giác tay & 3 điệu cốt lõi",
    goal: "Lấy lại sự thoải mái ở cổ tay và nhớ chắc các điệu nền tảng để giữ nhịp không bị mỏi.",
    tasks: [
      {
        id: "s1-posture",
        label: "Ngồi thẳng lưng, không gù cổ quá sâu khi đánh Bass, thả lỏng hai vai trong 5 phút khởi động.",
      },
      {
        id: "s1-pop",
        label: "Đánh trơn tru Pop Cơ bản ở 80 BPM trong 2 phút liên tục với Click.",
        targetGrooveId: "pop-basic",
        targetBpm: 80,
      },
      {
        id: "s1-ballad",
        label: "Ôn lại Ballad 4/4 ở 68 BPM, phân biệt rõ lực đánh Bass (mạnh) và Ghost note (nhỏ).",
        targetGrooveId: "ballad-44",
        targetBpm: 68,
      },
      {
        id: "s1-slowrock",
        label: "Giữ nhịp Slow Rock 6/8 ở 54 BPM đều 6 phách 1-2-3-4-5-6.",
        targetGrooveId: "slow-rock-68",
        targetBpm: 54,
      },
    ],
  },
  {
    id: "stage-2",
    stageNumber: 2,
    title: "Chặng 2 · Làm dày tiếng với Ghost Note & Câu báo",
    goal: "Không còn đánh trơ khung cơ bản; biết thêm lót tay R-L và báo chuyển đoạn vào điệp khúc.",
    tasks: [
      {
        id: "s2-single-stroke",
        label: "Chạy đều Single Stroke (R-L-R-L) ở 78–86 BPM mà cổ tay vẫn mềm.",
        targetGrooveId: "pop-single-stroke",
        targetBpm: 82,
      },
      {
        id: "s2-pop-var",
        label: "Bật chế độ 3 ô nhịp + 1 câu báo (Fill-in) trên điệu Pop mà không bị vấp về phách 1.",
        targetGrooveId: "pop-basic",
        targetBpm: 90,
      },
      {
        id: "s2-mute-check",
        label: "Tắt tiếng Cajon mẫu (chỉ nghe Click) đánh đúng 8 ô nhịp không sai vị trí Snare.",
      },
    ],
  },
  {
    id: "stage-3",
    stageNumber: 3,
    title: "Chặng 3 · Mở rộng thể loại & Ghép bài hát thực tế",
    goal: "Đánh được từ 6–10 bài hát quen thuộc thuộc nhiều thể loại khác nhau.",
    tasks: [
      {
        id: "s3-bolero-rumba",
        label: "Ôn chắc Bolero (68 BPM) và Rumba (88 BPM) để đệm nhạc trữ tình / cafe acoustic.",
        targetGrooveId: "bolero-44",
        targetBpm: 68,
      },
      {
        id: "s3-upbeat",
        label: "Đánh vững Disco (116 BPM) và Funky (94 BPM) cho các bài không khí sôi động.",
        targetGrooveId: "disco-44",
        targetBpm: 116,
      },
      {
        id: "s3-songs",
        label: "Ghi âm lại bản thân đánh trọn 1 bài hát từ Intro tới Ending và tự nghe lại lỗi nhịp.",
      },
    ],
  },
  {
    id: "stage-4",
    stageNumber: 4,
    title: "Chặng 4 · Cứng tay chuẩn bị đi diễn với Band",
    goal: "Giữ đồng hồ nhịp bên trong vững vàng, kiểm soát âm lượng (dynamic) và tương tác tốt với Guitar/Vocal.",
    tasks: [
      {
        id: "s4-gap-click",
        label: "Vượt bài tập Gap Click (3 ô nhịp có Click, tắt 1 ô nhịp) mà về lại phách 1 khớp khít.",
      },
      {
        id: "s4-dynamic",
        label: "Tập kiểm soát Dynamic: Verse đánh nhỏ (~40% lực), Pre-Chorus tăng dần, Chorus bung đủ lực.",
      },
      {
        id: "s4-band-mode",
        label: "Bật chế độ Đệm Guitar mẫu trong Phòng tập, giữ chắc 12 ô nhịp không chạy nhịp (rush) hay rớt nhịp (drag).",
      },
      {
        id: "s4-setlist",
        label: "Hoàn thành ít nhất 5 bài ở trạng thái 'Chắc tay đi band' trong Sổ bài hát.",
      },
    ],
  },
];
