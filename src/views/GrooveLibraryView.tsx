import { useEffect, useMemo, useRef, useState } from "react";
import { Play, Search, Square, X } from "lucide-react";
import { cajonAudio } from "../audio/cajonAudio";
import { CATEGORY_LABELS, GROOVE_PRESETS } from "../data/grooves";
import type {
  GrooveCategory,
  GrooveMastery,
  GroovePreset,
  GrooveTierKey,
  NotationMode,
} from "../types/cajon";
import { formatStepCellToken, matchesVietnameseQuery } from "../utils/text";
import { Button, cn } from "../components/ui/Button";
import { HorizontalScrollRow } from "../components/ui/HorizontalScrollRow";
import { SegmentedControl } from "../components/ui/SegmentedControl";
import { SelectField } from "../components/ui/SelectField";
import { StatusBadge, type BadgeTone } from "../components/ui/StatusBadge";

interface GrooveLibraryViewProps {
  masteryMap: Record<string, GrooveMastery>;
  notationMode: NotationMode;
  onChangeNotationMode: (mode: NotationMode) => void;
  onChangeMastery: (grooveId: string, next: GrooveMastery) => void;
  onSendToStudio: (grooveId: string, tier: GrooveTierKey, bpm: number) => void;
}

const MASTERY_META: Record<GrooveMastery, { label: string; tone: BadgeTone }> = {
  unlearned: { label: "Chưa ôn", tone: "neutral" },
  reviewing: { label: "Đang ôn", tone: "warning" },
  solid: { label: "Đã nhớ chắc", tone: "success" },
};

export function GrooveLibraryView({
  masteryMap,
  notationMode,
  onChangeNotationMode,
  onChangeMastery,
  onSendToStudio,
}: GrooveLibraryViewProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<GrooveCategory | "all">("all");
  const [masteryFilter, setMasteryFilter] = useState<GrooveMastery | "all">("all");
  const [cardTiers, setCardTiers] = useState<Record<string, GrooveTierKey>>({});
  const [previewingKey, setPreviewingKey] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const previewTimerRef = useRef<number | null>(null);

  const stopPreview = () => {
    if (previewTimerRef.current !== null) {
      window.clearInterval(previewTimerRef.current);
      previewTimerRef.current = null;
    }
    cajonAudio.stopSustainedVoices();
    setPreviewingKey(null);
  };

  useEffect(() => {
    return () => stopPreview();
  }, []);

  const togglePreview = (groove: GroovePreset, tier: GrooveTierKey) => {
    const key = `${groove.id}:${tier}`;
    if (previewingKey === key) {
      stopPreview();
      return;
    }

    stopPreview();
    const ctx = cajonAudio.ensureContext();
    const steps = groove.tiers[tier].steps;
    const stepDuration =
      groove.timeSignature === "6/8"
        ? 60 / (groove.defaultBpm * 6)
        : 60 / (groove.defaultBpm * 4);

    let stepIdx = 0;
    let nextTime = ctx.currentTime + 0.04;
    setPreviewingKey(key);

    previewTimerRef.current = window.setInterval(() => {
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
  };

  const filteredGrooves = useMemo(() => {
    const q = searchQuery.trim();
    return GROOVE_PRESETS.filter((g) => {
      if (selectedCategory !== "all" && g.category !== selectedCategory) return false;
      const m = masteryMap[g.id] ?? "unlearned";
      if (masteryFilter !== "all" && m !== masteryFilter) return false;
      if (!q) return true;
      return (
        matchesVietnameseQuery(g.name, q) ||
        matchesVietnameseQuery(g.shortName, q) ||
        matchesVietnameseQuery(g.summary, q) ||
        g.exampleSongs.some((song) => matchesVietnameseQuery(song, q))
      );
    });
  }, [searchQuery, selectedCategory, masteryFilter, masteryMap]);

  // Tự dừng tiếng nghe thử nếu điệu đang phát bị ẩn bởi bộ lọc hoặc tìm kiếm
  useEffect(() => {
    if (!previewingKey) return;
    const grooveId = previewingKey.split(":")[0];
    if (!filteredGrooves.some((g) => g.id === grooveId)) {
      stopPreview();
    }
  }, [filteredGrooves, previewingKey]);

  const categories = Object.entries(CATEGORY_LABELS) as Array<[GrooveCategory | "all", string]>;

  return (
    <div className="space-y-4">
      {/* Thanh tìm kiếm & lọc */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative min-w-0 flex-1 sm:max-w-sm">
            <Search
              className="pointer-events-none absolute inset-y-0 left-3.5 my-auto size-4 text-muted"
              aria-hidden="true"
            />
            <input
              ref={searchInputRef}
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm điệu hoặc bài hát"
              className="h-11 w-full rounded-xl border border-border-strong bg-surface pr-10 pl-10 text-base text-foreground outline-hidden transition-colors placeholder:text-muted focus:border-focus focus:ring-2 focus:ring-focus md:h-10 md:text-sm [&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none"
            />
            {searchQuery ? (
              <button
                type="button"
                aria-label="Xoá từ khoá"
                onClick={() => {
                  setSearchQuery("");
                  searchInputRef.current?.focus();
                }}
                className="absolute inset-y-0 right-1 my-auto inline-flex size-8 cursor-pointer items-center justify-center rounded-lg text-muted outline-hidden hover:bg-foreground/5 hover:text-foreground"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl<NotationMode>
              ariaLabel="Kiểu ký hiệu điệu trống"
              value={notationMode}
              onChange={onChangeNotationMode}
              options={[
                { value: "coro", label: "B · S · g" },
                { value: "vocal", label: "Bùm · Chát" },
              ]}
            />
            <SelectField
              compact
              prefixLabel="Trạng thái"
              value={masteryFilter}
              onChange={(val) => setMasteryFilter(val as GrooveMastery | "all")}
              options={[
                { value: "all", label: "Tất cả" },
                { value: "unlearned", label: "Chưa ôn" },
                { value: "reviewing", label: "Đang ôn" },
                { value: "solid", label: "Đã nhớ chắc" },
              ]}
            />
          </div>
        </div>

        {/* Hàng chip lọc dòng nhạc */}
        <HorizontalScrollRow>
          {categories.map(([catKey, label]) => {
            const isActive = selectedCategory === catKey;
            return (
              <button
                key={catKey}
                type="button"
                aria-pressed={isActive}
                onClick={() => setSelectedCategory(catKey)}
                className={cn(
                  "h-9 shrink-0 cursor-pointer rounded-full px-3.5 text-sm font-medium outline-hidden transition-colors",
                  isActive
                    ? "bg-primary text-primary-foreground"
                    : "bg-foreground/5 text-foreground/70 hover:bg-foreground/10 hover:text-foreground"
                )}
              >
                {label}
              </button>
            );
          })}
        </HorizontalScrollRow>
      </div>

      {/* Kết quả */}
      {filteredGrooves.length === 0 ? (
        <div className="rounded-2xl border border-border bg-surface p-6 text-center">
          <p className="py-6 text-sm text-muted">
            Không có điệu trống nào khớp điều kiện đang lọc.{" "}
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setSelectedCategory("all");
                setMasteryFilter("all");
              }}
              className="inline cursor-pointer font-medium text-foreground underline-offset-4 outline-hidden hover:underline"
            >
              Xoá lọc
            </button>
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {filteredGrooves.map((groove) => {
            const currentTier = cardTiers[groove.id] ?? "basic";
            const mastery = masteryMap[groove.id] ?? "unlearned";
            const masteryInfo = MASTERY_META[mastery];
            const isPreviewing = previewingKey === `${groove.id}:${currentTier}`;
            const tierPattern = groove.tiers[currentTier];

            return (
              <section
                key={groove.id}
                className="flex flex-col rounded-2xl border border-border bg-surface p-4 sm:p-5"
              >
                {/* Header card */}
                <header className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold text-balance text-foreground">
                        {groove.name}
                      </h2>
                    </div>
                    <p className="mt-1 text-xs tabular-nums text-muted">
                      {groove.difficulty} · Nhịp {groove.timeSignature} · {groove.bpmRange[0]}–
                      {groove.bpmRange[1]} BPM
                    </p>
                  </div>

                  <StatusBadge tone={masteryInfo.tone} label={masteryInfo.label} />
                </header>

                <p className="mt-3 text-sm text-pretty text-foreground/85">{groove.summary}</p>

                {/* Chuyển đổi 3 nấc: Gốc -> Biến thể -> Câu báo */}
                <div className="mt-4 rounded-xl bg-background p-2.5 sm:p-3">
                  <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
                    <SegmentedControl<GrooveTierKey>
                      ariaLabel={`Nấc của ${groove.name}`}
                      value={currentTier}
                      onChange={(t) => {
                        setCardTiers((prev) => ({ ...prev, [groove.id]: t }));
                        if (previewingKey?.startsWith(`${groove.id}:`)) {
                          stopPreview();
                        }
                      }}
                      options={[
                        { value: "basic", label: "Mẫu gốc" },
                        { value: "variation", label: "Biến thể" },
                        { value: "fill", label: "Câu báo" },
                      ]}
                    />

                    <button
                      type="button"
                      onClick={() => togglePreview(groove, currentTier)}
                      className={cn(
                        "inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-xs font-medium outline-hidden transition-colors sm:px-3",
                        isPreviewing
                          ? "bg-primary text-primary-foreground"
                          : "border border-border-strong bg-surface text-foreground hover:bg-button-hover"
                      )}
                    >
                      {isPreviewing ? (
                        <>
                          <Square className="size-3" aria-hidden="true" />
                          Dừng nghe
                        </>
                      ) : (
                        <>
                          <Play className="size-3" aria-hidden="true" />
                          Nghe thử
                        </>
                      )}
                    </button>
                  </div>

                  <div
                    className={cn(
                      "mt-2.5 grid gap-2 font-mono text-xs leading-relaxed text-foreground",
                      groove.timeSignature === "4/4"
                        ? "grid-cols-2 sm:grid-cols-4"
                        : groove.timeSignature === "3/4"
                          ? "grid-cols-3"
                          : "grid-cols-2"
                    )}
                  >
                    {(() => {
                      const groupSize = groove.timeSignature === "6/8" ? 6 : 4;
                      const groups: typeof tierPattern.steps[] = [];
                      for (let i = 0; i < tierPattern.steps.length; i += groupSize) {
                        groups.push(tierPattern.steps.slice(i, i + groupSize));
                      }
                      return groups.map((group, gIdx) => (
                        <span
                          key={gIdx}
                          className="inline-flex flex-wrap items-center gap-x-1 gap-y-0.5 rounded-lg bg-surface px-2 py-1"
                        >
                          {group.map((cell, cIdx) => {
                            const label = formatStepCellToken(cell, notationMode);
                            const isRest = label === "·";
                            return (
                              <span
                                key={cIdx}
                                className={cn(
                                  isRest ? "text-muted" : "font-semibold text-foreground"
                                )}
                              >
                                {label}
                              </span>
                            );
                          })}
                        </span>
                      ));
                    })()}
                  </div>
                  <p className="mt-1.5 text-xs text-pretty text-muted">{tierPattern.description}</p>
                </div>

                {/* Mẹo Coro & Bài hát gợi ý */}
                <div className="mt-3 space-y-1 text-xs text-muted">
                  <p className="text-pretty">
                    <span className="font-medium text-foreground">Mẹo tay:</span> {groove.coroTip}
                  </p>
                  <p className="text-pretty">
                    <span className="font-medium text-foreground">Bài ghép thử:</span>{" "}
                    {groove.exampleSongs.join(", ")}
                  </p>
                </div>

                {/* Footer hành động */}
                <div className="mt-auto pt-4">
                  <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
                    <SelectField
                      compact
                      value={mastery}
                      onChange={(val) => onChangeMastery(groove.id, val as GrooveMastery)}
                      options={[
                        { value: "unlearned", label: "Chưa ôn" },
                        { value: "reviewing", label: "Đang ôn" },
                        { value: "solid", label: "Đã nhớ chắc" },
                      ]}
                    />

                    <Button
                      variant="outline"
                      icon={Play}
                      className="shrink-0 whitespace-nowrap px-3 sm:px-4"
                      onClick={() => {
                        stopPreview();
                        onSendToStudio(groove.id, currentTier, groove.defaultBpm);
                      }}
                    >
                      Đưa vào Phòng tập
                    </Button>
                  </footer>
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
