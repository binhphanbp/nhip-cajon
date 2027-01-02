import { useRef, useState } from "react";
import { Check, Download, Play, RotateCcw, Trash2, Upload, Volume2 } from "lucide-react";
import { cajonAudio } from "../audio/cajonAudio";
import { LIVE_BAND_TIPS, SONG_DYNAMIC_MAP } from "../data/curriculum";
import { GROOVE_PRESETS } from "../data/grooves";
import { CORO_TECHNIQUE_CARDS, ROADMAP_STAGES } from "../data/roadmap";
import type {
  GrooveMastery,
  GrooveTierKey,
  PracticeSessionLog,
  SongItem,
  StudioLaunchOptions,
} from "../types/cajon";
import { Button, cn } from "../components/ui/Button";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";

interface RoadmapViewProps {
  masteryMap: Record<string, GrooveMastery>;
  songs: SongItem[];
  completedTaskIds: string[];
  onToggleTask: (taskId: string) => void;
  sessionLogs: PracticeSessionLog[];
  onDeleteSessionLog?: (logId: string) => void;
  onOpenDrillInStudio: (
    grooveId: string,
    bpm: number,
    tier?: GrooveTierKey,
    launchOptions?: StudioLaunchOptions
  ) => void;
  onExportBackup: () => void;
  onImportBackup: (jsonText: string) => void;
  onResetAllData: () => void;
}

export function RoadmapView({
  masteryMap,
  songs,
  completedTaskIds,
  onToggleTask,
  sessionLogs,
  onDeleteSessionLog,
  onOpenDrillInStudio,
  onExportBackup,
  onImportBackup,
  onResetAllData,
}: RoadmapViewProps) {
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const solidGroovesCount = Object.values(masteryMap).filter((v) => v === "solid").length;
  const bandReadySongsCount = songs.filter((s) => s.status === "band-ready").length;
  const totalTasks = ROADMAP_STAGES.reduce((sum, st) => sum + st.tasks.length, 0);
  const doneTasksCount = completedTaskIds.length;
  const totalLoggedMinutes = sessionLogs.reduce((sum, log) => sum + log.minutes, 0);

  const playTechSample = (type: "bass" | "snare" | "ghost" | "tone") => {
    if (type === "bass") cajonAudio.triggerBass(undefined, 1, 0.9);
    else if (type === "snare") cajonAudio.triggerSnare(undefined, 1, 0.9);
    else if (type === "tone") cajonAudio.triggerTone(undefined, 1, 0.9);
    else cajonAudio.triggerGhost(undefined, 0.9);
  };

  return (
    <div className="space-y-6">
      {/* 4 Ô số liệu tổng hợp (2x2 ở mobile, 4 cột ở lg) */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
          <p className="text-xs font-medium text-muted">Điệu đã nhớ chắc</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
            {solidGroovesCount}/{GROOVE_PRESETS.length}
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
          <p className="text-xs font-medium text-muted">Bài chắc tay đi band</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
            {bandReadySongsCount}/{songs.length}
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
          <p className="text-xs font-medium text-balance text-muted">Mốc lộ trình hoàn thành</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
            {doneTasksCount}/{totalTasks}
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
          <p className="text-xs font-medium text-muted">Thời lượng đã lưu</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
            {totalLoggedMinutes} phút
          </p>
        </div>
      </section>

      {/* Phần 1: Ôn lại 4 thế âm chuẩn Coro Cajon (lưới 2x2 cân đối) */}
      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold text-foreground">
            Ôn nhanh 4 thế âm cốt lõi Coro Cajon
          </h2>
          <p className="mt-1 text-sm text-pretty text-muted">
            Khởi động 3 phút trước khi ghép điệu để nhớ đúng điểm chạm trên nửa trên mặt trống và giữ cổ tay mềm.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {CORO_TECHNIQUE_CARDS.map((card) => (
            <article
              key={card.id}
              className="flex flex-col rounded-2xl border border-border bg-surface p-4 sm:p-5"
            >
              <header className="flex items-start gap-2.5">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary-light font-mono text-sm font-semibold text-primary">
                  {card.symbol}
                </span>
                <div className="min-w-0">
                  <h3 className="text-base font-semibold text-balance text-foreground">{card.title}</h3>
                  <p className="mt-0.5 text-xs text-pretty text-muted">{card.zone}</p>
                </div>
              </header>

              <div className="mt-3 space-y-1.5 text-sm">
                <p className="text-pretty text-foreground/85">{card.handCue}</p>
                <p className="text-xs text-pretty text-muted">
                  <span className="font-medium text-foreground">Tránh mỏi:</span>{" "}
                  {card.avoidTip}
                </p>
              </div>

              <div className="mt-auto pt-4">
                <Button
                  variant="outline"
                  icon={Volume2}
                  className="w-full"
                  onClick={() => playTechSample(card.soundType)}
                >
                  Nghe âm mẫu
                </Button>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Phần 2: Lộ trình 4 chặng tự ôn -> đánh Band */}
      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold text-foreground">
            Lộ trình 4 chặng từ ôn cơ bản đến sẵn sàng đi Band
          </h2>
          <p className="mt-1 text-sm text-muted">
            Đánh dấu từng mục khi bạn đã giữ nhịp thoải mái mà không bị gồng cổ tay.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {ROADMAP_STAGES.map((stage) => {
            const doneInStage = stage.tasks.filter((t) =>
              completedTaskIds.includes(t.id)
            ).length;
            const pct = Math.round((doneInStage / stage.tasks.length) * 100);

            return (
              <section
                key={stage.id}
                className="flex flex-col rounded-2xl border border-border bg-surface p-4 sm:p-5"
              >
                <header className="mb-3">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-base font-semibold text-pretty text-foreground">
                      {stage.title}
                    </h3>
                    <span className="shrink-0 text-xs font-medium tabular-nums text-muted">
                      {doneInStage}/{stage.tasks.length}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-pretty text-muted">{stage.goal}</p>

                  {/* Thanh tiến độ */}
                  <div
                    role="progressbar"
                    aria-valuenow={pct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`Tiến độ ${stage.title}`}
                    className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-background"
                  >
                    <div
                      className={cn(
                        "h-full rounded-full transition-[width] duration-200",
                        pct === 100 ? "bg-emerald-600" : "bg-primary"
                      )}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </header>

                <ul className="divide-y divide-border">
                  {stage.tasks.map((task) => {
                    const checked = completedTaskIds.includes(task.id);
                    return (
                      <li key={task.id} className="flex min-h-14 items-center justify-between gap-3 py-3">
                        <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3 text-sm">
                          <span className="relative mt-0.5 inline-flex shrink-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => onToggleTask(task.id)}
                              className="peer size-5 cursor-pointer appearance-none rounded-md border-[1.5px] border-border-strong bg-surface outline-hidden transition-colors not-checked:hover:border-foreground checked:border-primary checked:bg-primary"
                            />
                            <Check
                              className="pointer-events-none absolute inset-0 m-auto size-3.5 stroke-[3] text-primary-foreground opacity-0 peer-checked:opacity-100"
                              aria-hidden="true"
                            />
                          </span>
                          <span
                            className={cn(
                              "min-w-0 flex-1 text-pretty",
                              checked ? "text-muted line-through" : "text-foreground"
                            )}
                          >
                            {task.label}
                          </span>
                        </label>

                        {task.targetGrooveId && task.targetBpm ? (
                          <button
                            type="button"
                            onClick={() =>
                              onOpenDrillInStudio(
                                task.targetGrooveId!,
                                task.targetBpm!,
                                task.targetTier ?? "basic",
                                task.launchOptions
                              )
                            }
                            className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-border-strong bg-surface px-2.5 text-xs font-medium text-foreground outline-hidden transition-colors hover:bg-button-hover"
                          >
                            <Play className="size-3" aria-hidden="true" />
                            Tập
                          </button>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      </section>

      {/* Phần 2.5: Cẩm nang thực chiến đi Band Acoustic (Dynamic 5 đoạn & Tương tác Band) */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="flex flex-col rounded-2xl border border-border bg-surface p-4 sm:p-5">
          <h2 className="text-base font-semibold text-balance text-foreground">
            Bản đồ lực đánh (Dynamic) 5 đoạn bài hát
          </h2>
          <p className="mt-1 text-xs text-pretty text-muted">
            Tránh lỗi đánh 100% lực từ đầu tới cuối bài. Điều tiết to–nhỏ theo từng đoạn giúp bài có cao trào rõ rệt.
          </p>

          <ul className="mt-4 space-y-3">
            {SONG_DYNAMIC_MAP.map((sec) => (
              <li key={sec.id} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-foreground">
                    {sec.name}{" "}
                    <span className="font-normal text-muted">· {sec.cajonRole}</span>
                  </span>
                  <span className="font-mono tabular-nums text-primary">{sec.energyPct}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-background">
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{ width: `${sec.energyPct}%` }}
                  />
                </div>
                <p className="text-xs text-pretty text-muted">{sec.handCue}</p>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex flex-col rounded-2xl border border-border bg-surface p-4 sm:p-5">
          <h2 className="text-base font-semibold text-foreground">
            4 nguyên tắc thực chiến khi đánh chung Band Acoustic
          </h2>
          <p className="mt-1 text-xs text-pretty text-muted">
            Áp dụng ngay khi tập cùng Guitar, Bass và Ca sĩ ở quán cafe hoặc sân khấu nhỏ.
          </p>

          <ul className="mt-3 divide-y divide-border">
            {LIVE_BAND_TIPS.map((tip, idx) => (
              <li key={tip.id} className="py-3 first:pt-1 last:pb-0">
                <p className="text-sm font-medium text-pretty text-foreground">
                  {idx + 1}. {tip.title}
                </p>
                <p className="mt-1 text-xs text-pretty text-muted">{tip.detail}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Phần 3: Nhật ký tập & Sao lưu dữ liệu */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="flex flex-col rounded-2xl border border-border bg-surface p-4 sm:p-5">
          <h2 className="mb-3 text-base font-semibold text-foreground">
            Nhật ký các buổi tập gần đây
          </h2>
          {sessionLogs.length === 0 ? (
            <div className="flex flex-1 items-center justify-center py-6">
              <p className="text-center text-sm text-pretty text-muted">
                Chưa có buổi tập nào được lưu. Bấm lưu thời gian ở Phòng tập sau khi luyện xong.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {sessionLogs.slice(0, 6).map((log) => (
                <li
                  key={log.id}
                  className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">
                      {log.grooveName} · {log.bpm} BPM
                    </p>
                    <p className="text-xs text-muted">{log.dateIso}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="text-sm font-medium tabular-nums text-foreground">
                      {log.minutes} phút
                    </span>
                    {onDeleteSessionLog ? (
                      <button
                        type="button"
                        aria-label={`Xoá nhật ký ${log.grooveName} lúc ${log.dateIso}`}
                        onClick={() => onDeleteSessionLog(log.id)}
                        className="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg text-muted outline-hidden transition-colors hover:bg-rose-500/10 hover:text-rose-700"
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="flex flex-col rounded-2xl border border-border bg-surface p-4 sm:p-5">
          <h2 className="text-base font-semibold text-foreground">
            Sao lưu &amp; Đồng bộ dữ liệu cá nhân
          </h2>
          <p className="mt-1 text-sm text-pretty text-muted">
            Toàn bộ bài giảng, sổ bài hát, tiến độ các điệu và nhật ký tập được lưu trực tiếp trong trình duyệt này. Xuất file JSON khi bạn muốn chuyển sang điện thoại hoặc máy tính khác.
          </p>

          <div className="mt-4 grid grid-cols-2 gap-2 xl:flex xl:items-center">
            <Button
              variant="outline"
              icon={Download}
              className="whitespace-nowrap"
              onClick={onExportBackup}
            >
              Xuất JSON
            </Button>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => {
                  if (typeof reader.result === "string") {
                    onImportBackup(reader.result);
                  }
                };
                reader.readAsText(file);
                e.target.value = "";
              }}
            />
            <Button
              variant="outline"
              icon={Upload}
              className="whitespace-nowrap"
              onClick={() => fileInputRef.current?.click()}
            >
              Nhập JSON
            </Button>

            <Button
              variant="danger"
              icon={RotateCcw}
              className="col-span-2 whitespace-nowrap xl:ml-auto"
              onClick={() => setConfirmResetOpen(true)}
            >
              Đặt lại dữ liệu
            </Button>
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={confirmResetOpen}
        title="Đặt lại toàn bộ dữ liệu?"
        subjectName="Tiến độ lộ trình, bài giảng, nhật ký và sổ bài hát"
        description="sẽ quay về danh sách mẫu ban đầu và không khôi phục được nếu bạn chưa xuất file sao lưu."
        confirmLabel="Đặt lại dữ liệu"
        tone="danger"
        onCancel={() => setConfirmResetOpen(false)}
        onConfirm={() => {
          onResetAllData();
          setConfirmResetOpen(false);
        }}
      />
    </div>
  );
}
