import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  ExternalLink,
  MoreHorizontal,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { GROOVE_PRESETS } from "../data/grooves";
import { useModalDialog } from "../hooks/useModalDialog";
import type { SongItem, SongStatus } from "../types/cajon";
import { matchesVietnameseQuery, normalizeAndValidateUrl } from "../utils/text";
import { Button, cn } from "../components/ui/Button";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import { SelectField } from "../components/ui/SelectField";
import { StatusBadge, type BadgeTone } from "../components/ui/StatusBadge";

interface SongsViewProps {
  songs: SongItem[];
  onAddSong: (song: Omit<SongItem, "id" | "updatedAt">) => void;
  onUpdateSong: (id: string, patch: Partial<Omit<SongItem, "id">>) => void;
  onDeleteSong: (id: string) => void;
  onPracticeSong: (song: SongItem) => void;
}

const SONG_STATUS_META: Record<SongStatus, { label: string; tone: BadgeTone }> = {
  learning: { label: "Mới ôn", tone: "neutral" },
  okay: { label: "Tạm ổn", tone: "warning" },
  "band-ready": { label: "Chắc tay đi band", tone: "success" },
};

interface RowActionMenuProps {
  song: SongItem;
  onEdit: () => void;
  onChangeStatus: (nextStatus: SongStatus) => void;
  onRequestDelete: () => void;
}

function RowActionMenu({ song, onEdit, onChangeStatus, onRequestDelete }: RowActionMenuProps) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  useLayoutEffect(() => {
    if (!open) return;
    const updatePos = () => {
      if (!btnRef.current) return;
      const rect = btnRef.current.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > window.innerHeight) {
        setOpen(false);
        return;
      }
      const measuredRect = menuRef.current?.getBoundingClientRect();
      const menuWidth = measuredRect?.width || 208;
      const menuHeight = measuredRect?.height || 248;
      const left = Math.max(12, Math.min(window.innerWidth - menuWidth - 12, rect.right - menuWidth));
      const spaceBelow = window.innerHeight - rect.bottom;
      const top =
        spaceBelow < menuHeight + 16
          ? Math.max(12, rect.top - menuHeight - 6)
          : rect.bottom + 6;
      setPos({ top, left });
    };

    updatePos();
    const onViewportChange = (e: Event) => {
      if (e.type === "scroll" && menuRef.current?.contains(e.target as Node)) {
        return;
      }
      updatePos();
    };
    window.addEventListener("resize", onViewportChange);
    window.addEventListener("scroll", onViewportChange, true);
    return () => {
      window.removeEventListener("resize", onViewportChange);
      window.removeEventListener("scroll", onViewportChange, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onOutside(e: MouseEvent) {
      if (
        btnRef.current?.contains(e.target as Node) ||
        menuRef.current?.contains(e.target as Node)
      ) {
        return;
      }
      setOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        btnRef.current?.focus();
        return;
      }
      const items = Array.from(
        menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []
      );
      if (items.length === 0) return;
      const activeIdx = items.findIndex((el) => el === document.activeElement);
      if (e.key === "ArrowDown") {
        e.preventDefault();
        const nextIdx = activeIdx < 0 ? 0 : (activeIdx + 1) % items.length;
        items[nextIdx]?.focus();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        const nextIdx = activeIdx <= 0 ? items.length - 1 : activeIdx - 1;
        items[nextIdx]?.focus();
      } else if (e.key === "Home") {
        e.preventDefault();
        items[0]?.focus();
      } else if (e.key === "End") {
        e.preventDefault();
        items[items.length - 1]?.focus();
      }
    }
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        aria-label={`Thao tác cho bài ${song.title}`}
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        className={cn(
          "inline-flex size-8 cursor-pointer items-center justify-center rounded-lg text-muted outline-hidden transition-colors hover:bg-foreground/8 hover:text-foreground",
          open && "bg-foreground/8 text-foreground"
        )}
      >
        <MoreHorizontal className="size-4" aria-hidden="true" />
      </button>

      {open
        ? createPortal(
            <div
              ref={menuRef}
              role="menu"
              style={{ position: "fixed", top: `${pos.top}px`, left: `${pos.left}px`, zIndex: 85 }}
              className="w-52 rounded-2xl border border-border bg-surface-overlay py-1 shadow-popover"
            >
              <div className="flex flex-col gap-1 px-1">
                <button
                  type="button"
                  role="menuitem"
                  onMouseEnter={(e) => e.currentTarget.focus()}
                  onClick={() => {
                    setOpen(false);
                    onEdit();
                  }}
                  className="flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 text-sm text-foreground outline-hidden focus:bg-item-hover"
                >
                  <Pencil className="size-4 shrink-0 text-muted" aria-hidden="true" />
                  Sửa thông tin bài
                </button>
                {song.referenceUrl && /^https?:\/\//i.test(song.referenceUrl) ? (
                  <a
                    href={song.referenceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    role="menuitem"
                    onMouseEnter={(e) => e.currentTarget.focus()}
                    onClick={() => setOpen(false)}
                    className="flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 text-sm text-foreground outline-hidden focus:bg-item-hover"
                  >
                    <ExternalLink className="size-4 shrink-0 text-muted" aria-hidden="true" />
                    Mở link nhạc mẫu
                  </a>
                ) : null}
              </div>

              <hr className="my-1 border-border" />

              <div className="flex flex-col gap-0.5 px-1">
                <p className="px-3 py-1 text-xs font-medium text-muted">Đổi trạng thái</p>
                {(Object.keys(SONG_STATUS_META) as SongStatus[]).map((statusKey) => {
                  const isCurrent = song.status === statusKey;
                  return (
                    <button
                      key={statusKey}
                      type="button"
                      role="menuitem"
                      onMouseEnter={(e) => e.currentTarget.focus()}
                      onClick={() => {
                        setOpen(false);
                        if (!isCurrent) onChangeStatus(statusKey);
                      }}
                      className="flex min-h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-3 text-sm text-foreground outline-hidden focus:bg-item-hover"
                    >
                      <span>{SONG_STATUS_META[statusKey].label}</span>
                      {isCurrent ? (
                        <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />
                      ) : null}
                    </button>
                  );
                })}
              </div>

              <hr className="my-1 border-border" />

              <div className="flex flex-col gap-1 px-1">
                <button
                  type="button"
                  role="menuitem"
                  onMouseEnter={(e) => e.currentTarget.focus()}
                  onClick={() => {
                    setOpen(false);
                    onRequestDelete();
                  }}
                  className="group flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 text-sm text-foreground outline-hidden focus:bg-rose-500/10 focus:text-rose-700"
                >
                  <Trash2
                    className="size-4 shrink-0 text-muted group-focus:text-rose-700"
                    aria-hidden="true"
                  />
                  Xoá bài hát
                </button>
              </div>
            </div>,
            document.body
          )
        : null}
    </>
  );
}

interface SongFormModalProps {
  open: boolean;
  editingSong: SongItem | null;
  onClose: () => void;
  onSave: (payload: Omit<SongItem, "id" | "updatedAt">) => void;
}

function SongFormModal({ open, editingSong, onClose, onSave }: SongFormModalProps) {
  const titleId = useId();
  const artistId = useId();
  const bpmId = useId();
  const keyId = useId();
  const noteId = useId();
  const urlId = useId();

  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [grooveId, setGrooveId] = useState(GROOVE_PRESETS[0].id);
  const [bpmInput, setBpmInput] = useState("88");
  const [keyNote, setKeyNote] = useState("");
  const [structureNote, setStructureNote] = useState("");
  const [referenceUrl, setReferenceUrl] = useState("");
  const [status, setStatus] = useState<SongStatus>("learning");
  const [errors, setErrors] = useState<{
    title?: string;
    bpm?: string;
    referenceUrl?: string;
  }>({});

  const dialogRef = useRef<HTMLDivElement>(null);
  const firstInputRef = useRef<HTMLInputElement>(null);

  useModalDialog({
    open,
    dialogRef,
    initialFocusRef: firstInputRef,
    onClose,
  });

  useEffect(() => {
    if (!open) return;
    if (editingSong) {
      setTitle(editingSong.title);
      setArtist(editingSong.artist);
      setGrooveId(editingSong.grooveId);
      setBpmInput(String(editingSong.bpm));
      setKeyNote(editingSong.keyNote === "—" ? "" : editingSong.keyNote);
      setStructureNote(editingSong.structureNote);
      setReferenceUrl(editingSong.referenceUrl);
      setStatus(editingSong.status);
    } else {
      setTitle("");
      setArtist("");
      setGrooveId("pop-basic");
      setBpmInput("88");
      setKeyNote("");
      setStructureNote("");
      setReferenceUrl("");
      setStatus("learning");
    }
    setErrors({});
  }, [open, editingSong]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: { title?: string; bpm?: string; referenceUrl?: string } = {};
    if (!title.trim()) {
      nextErrors.title = "Nhập tên bài hát để lưu vào sổ tay.";
    }
    const parsedBpm = Number(bpmInput);
    if (!bpmInput.trim() || !Number.isFinite(parsedBpm) || parsedBpm < 40 || parsedBpm > 180) {
      nextErrors.bpm = "Tốc độ BPM hợp lệ nằm trong khoảng 40 đến 180.";
    }
    const urlCheck = normalizeAndValidateUrl(referenceUrl);
    if (urlCheck.error) {
      nextErrors.referenceUrl = urlCheck.error;
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    onSave({
      title: title.trim(),
      artist: artist.trim() || "Chưa rõ ca sĩ",
      grooveId,
      bpm: Math.round(parsedBpm),
      keyNote: keyNote.trim(),
      structureNote: structureNote.trim(),
      referenceUrl: urlCheck.value,
      status,
    });
    onClose();
  };

  return createPortal(
    // Luật I20: Modal có ô nhập thì bấm ra ngoài backdrop KHÔNG được đóng để tránh mất dữ liệu đang điền dở.
    <div className="fixed inset-0 z-90 flex items-start justify-center overflow-y-auto bg-black/30 p-4 sm:items-center">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="song-modal-title"
        className="w-full max-w-lg rounded-2xl border border-border bg-surface shadow-modal"
      >
        <header className="flex items-start justify-between gap-4 border-b border-border px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 id="song-modal-title" className="text-lg font-semibold text-foreground">
              {editingSong ? "Sửa thông tin bài hát" : "Thêm bài hát mới"}
            </h2>
            <p className="mt-1 text-sm/6 text-pretty text-muted">
              Gắn điệu trống, tốc độ BPM và ghi chú câu báo để mở tập ngay khi cần.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại"
            className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted outline-hidden hover:bg-foreground/5 hover:text-foreground"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </header>

        <form onSubmit={handleSubmit} noValidate>
          <div className="max-h-[70dvh] space-y-4 overflow-y-auto px-5 py-5 sm:px-6">
            <div className="space-y-1.5">
              <label
                htmlFor={titleId}
                className="w-fit cursor-pointer text-sm font-medium text-foreground"
              >
                Tên bài hát <span className="text-red-600">*</span>
              </label>
              <input
                ref={firstInputRef}
                id={titleId}
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (errors.title) setErrors((prev) => ({ ...prev, title: undefined }));
                }}
                placeholder="Ví dụ: Nơi Này Có Anh"
                className={cn(
                  "h-11 w-full rounded-xl border bg-surface px-4 text-base text-foreground outline-hidden transition-colors placeholder:text-muted md:h-10 md:text-sm",
                  errors.title
                    ? "border-red-500 focus:ring-2 focus:ring-red-500/10"
                    : "border-border-strong focus:border-focus focus:ring-2 focus:ring-focus"
                )}
              />
              <p className="min-h-4 text-xs text-red-600">{errors.title ?? ""}</p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor={artistId}
                  className="w-fit cursor-pointer text-sm font-medium text-foreground"
                >
                  Ca sĩ / Tác giả
                </label>
                <input
                  id={artistId}
                  type="text"
                  value={artist}
                  onChange={(e) => setArtist(e.target.value)}
                  className="h-11 w-full rounded-xl border border-border-strong bg-surface px-4 text-base text-foreground outline-hidden transition-colors focus:border-focus focus:ring-2 focus:ring-focus md:h-10 md:text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor={keyId}
                  className="w-fit cursor-pointer text-sm font-medium text-foreground"
                >
                  Giọng / Tone (tuỳ chọn)
                </label>
                <input
                  id={keyId}
                  type="text"
                  value={keyNote}
                  onChange={(e) => setKeyNote(e.target.value)}
                  placeholder="Ví dụ: C trưởng"
                  className="h-11 w-full rounded-xl border border-border-strong bg-surface px-4 text-base text-foreground outline-hidden transition-colors placeholder:text-muted focus:border-focus focus:ring-2 focus:ring-focus md:h-10 md:text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_120px]">
              <SelectField
                label="Điệu trống chính"
                value={grooveId}
                searchable
                searchPlaceholder="Tìm tên điệu"
                onChange={(nextId) => {
                  setGrooveId(nextId);
                  const found = GROOVE_PRESETS.find((g) => g.id === nextId);
                  if (found && !editingSong) setBpmInput(String(found.defaultBpm));
                }}
                options={GROOVE_PRESETS.map((g) => ({
                  value: g.id,
                  label: g.name,
                  hint: `${g.timeSignature} · ${g.bpmRange[0]}–${g.bpmRange[1]} BPM`,
                }))}
              />

              <div className="space-y-1.5">
                <label
                  htmlFor={bpmId}
                  className="w-fit cursor-pointer text-sm font-medium text-foreground"
                >
                  BPM
                </label>
                <input
                  id={bpmId}
                  type="number"
                  value={bpmInput}
                  onChange={(e) => {
                    setBpmInput(e.target.value);
                    if (errors.bpm) setErrors((prev) => ({ ...prev, bpm: undefined }));
                  }}
                  className={cn(
                    "h-11 w-full rounded-xl border bg-surface px-3.5 text-base tabular-nums text-foreground outline-hidden transition-colors md:h-10 md:text-sm",
                    errors.bpm
                      ? "border-red-500 focus:ring-2 focus:ring-red-500/10"
                      : "border-border-strong focus:border-focus focus:ring-2 focus:ring-focus"
                  )}
                />
                <p className="min-h-4 text-xs text-red-600">{errors.bpm ?? ""}</p>
              </div>
            </div>

            <SelectField
              label="Mức độ tự tin"
              value={status}
              onChange={(val) => setStatus(val as SongStatus)}
              options={[
                { value: "learning", label: "Mới ôn", hint: "Cần tập chậm với Click" },
                { value: "okay", label: "Tạm ổn", hint: "Đánh theo được bài mẫu" },
                { value: "band-ready", label: "Chắc tay đi band", hint: "Giữ vững nhịp và chuyển đoạn" },
              ]}
            />

            <div className="space-y-1.5">
              <label
                htmlFor={noteId}
                className="w-fit cursor-pointer text-sm font-medium text-foreground"
              >
                Ghi chú cấu trúc &amp; câu báo
              </label>
              <textarea
                id={noteId}
                rows={2}
                value={structureNote}
                onChange={(e) => setStructureNote(e.target.value)}
                placeholder="Ghi nhớ đoạn vào điệp khúc, điểm dừng hoặc chỗ báo trống"
                className="w-full rounded-xl border border-border-strong bg-surface px-4 py-2.5 text-base text-foreground outline-hidden transition-colors placeholder:text-muted focus:border-focus focus:ring-2 focus:ring-focus md:text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor={urlId}
                className="w-fit cursor-pointer text-sm font-medium text-foreground"
              >
                Link nhạc tham khảo (YouTube / beat)
              </label>
              <input
                id={urlId}
                type="text"
                inputMode="url"
                value={referenceUrl}
                onChange={(e) => {
                  setReferenceUrl(e.target.value);
                  if (errors.referenceUrl) {
                    setErrors((prev) => ({ ...prev, referenceUrl: undefined }));
                  }
                }}
                placeholder="https://youtube.com/..."
                className={cn(
                  "h-11 w-full rounded-xl border bg-surface px-4 text-base text-foreground outline-hidden transition-colors placeholder:text-muted md:h-10 md:text-sm",
                  errors.referenceUrl
                    ? "border-red-500 focus:ring-2 focus:ring-red-500/10"
                    : "border-border-strong focus:border-focus focus:ring-2 focus:ring-focus"
                )}
              />
              <p className="min-h-4 text-xs text-red-600">{errors.referenceUrl ?? ""}</p>
            </div>
          </div>

          <footer className="flex flex-col-reverse gap-2 border-t border-border px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
            <Button
              variant="secondary"
              className="min-h-11 md:min-h-10"
              onClick={onClose}
            >
              Huỷ
            </Button>
            <Button type="submit" variant="primary" className="min-h-11 md:min-h-10">
              {editingSong ? "Lưu thay đổi" : "Thêm bài hát"}
            </Button>
          </footer>
        </form>
      </div>
    </div>,
    document.body
  );
}

export function SongsView({
  songs,
  onAddSong,
  onUpdateSong,
  onDeleteSong,
  onPracticeSong,
}: SongsViewProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<SongStatus | "all">("all");
  const [grooveFilter, setGrooveFilter] = useState<string>("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSong, setEditingSong] = useState<SongItem | null>(null);
  const [songToDelete, setSongToDelete] = useState<SongItem | null>(null);

  const searchRef = useRef<HTMLInputElement>(null);
  const addSongBtnRef = useRef<HTMLButtonElement>(null);

  const grooveNameById = useMemo(() => {
    const map = new Map<string, string>();
    GROOVE_PRESETS.forEach((g) => map.set(g.id, g.shortName));
    return map;
  }, []);

  const filteredSongs = useMemo(() => {
    const q = searchQuery.trim();
    return songs.filter((song) => {
      if (statusFilter !== "all" && song.status !== statusFilter) return false;
      if (grooveFilter !== "all" && song.grooveId !== grooveFilter) return false;
      if (!q) return true;
      const grooveName = grooveNameById.get(song.grooveId) ?? "";
      return (
        matchesVietnameseQuery(song.title, q) ||
        matchesVietnameseQuery(song.artist, q) ||
        matchesVietnameseQuery(song.structureNote, q) ||
        matchesVietnameseQuery(song.keyNote, q) ||
        matchesVietnameseQuery(grooveName, q)
      );
    });
  }, [songs, searchQuery, statusFilter, grooveFilter, grooveNameById]);

  const hasFilters = searchQuery.trim() !== "" || statusFilter !== "all" || grooveFilter !== "all";

  return (
    <div className="space-y-4">
      {/* Thanh công cụ */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1 sm:min-w-52 lg:max-w-xs">
            <Search
              className="pointer-events-none absolute inset-y-0 left-3.5 my-auto size-4 text-muted"
              aria-hidden="true"
            />
            <input
              ref={searchRef}
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm bài, ca sĩ"
              className="h-11 w-full rounded-xl border border-border-strong bg-surface pr-10 pl-10 text-base text-foreground outline-hidden transition-colors placeholder:text-muted focus:border-focus focus:ring-2 focus:ring-focus md:h-10 md:text-sm [&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none"
            />
            {searchQuery ? (
              <button
                type="button"
                aria-label="Xoá từ khoá"
                onClick={() => {
                  setSearchQuery("");
                  searchRef.current?.focus();
                }}
                className="absolute inset-y-0 right-1 my-auto inline-flex size-8 cursor-pointer items-center justify-center rounded-lg text-muted outline-hidden hover:bg-foreground/5 hover:text-foreground"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <SelectField
              compact
              prefixLabel="Trạng thái"
              value={statusFilter}
              onChange={(val) => setStatusFilter(val as SongStatus | "all")}
              options={[
                { value: "all", label: "Tất cả" },
                { value: "learning", label: "Mới ôn" },
                { value: "okay", label: "Tạm ổn" },
                { value: "band-ready", label: "Chắc tay đi band" },
              ]}
            />

            <SelectField
              compact
              prefixLabel="Điệu"
              value={grooveFilter}
              onChange={setGrooveFilter}
              options={[
                { value: "all", label: "Tất cả" },
                ...GROOVE_PRESETS.map((g) => ({ value: g.id, label: g.shortName })),
              ]}
            />
          </div>
        </div>

        <Button
          ref={addSongBtnRef}
          variant="primary"
          icon={Plus}
          className="shrink-0 self-start lg:self-auto"
          onClick={() => {
            setEditingSong(null);
            setModalOpen(true);
          }}
        >
          Thêm bài hát
        </Button>
      </div>

      {/* Bảng dữ liệu (Desktop >= sm) & Danh sách dòng (Mobile < sm) trong cùng một khung bo góc (luật F4, R9) */}
      <div className="overflow-hidden rounded-2xl border border-border bg-surface">
        {filteredSongs.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted">
            {hasFilters ? (
              <>
                Không có bài hát nào khớp bộ lọc đang chọn.{" "}
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setStatusFilter("all");
                    setGrooveFilter("all");
                  }}
                  className="inline cursor-pointer font-medium text-foreground underline-offset-4 outline-hidden hover:underline"
                >
                  Xoá lọc
                </button>
              </>
            ) : (
              "Sổ bài hát đang trống"
            )}
          </p>
        ) : (
          <>
            {/* Bảng desktop */}
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-border text-xs font-medium text-muted">
                    <th className="min-w-52 px-4 py-3 font-medium">Bài hát &amp; Ghi chú</th>
                    <th className="whitespace-nowrap px-4 py-3 font-medium">Điệu chính</th>
                    <th className="hidden whitespace-nowrap px-4 py-3 font-medium lg:table-cell">BPM</th>
                    <th className="whitespace-nowrap px-4 py-3 font-medium">Trạng thái</th>
                    <th className="px-4 py-3 text-right font-medium">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredSongs.map((song) => {
                    const meta = SONG_STATUS_META[song.status];
                    const grooveName = grooveNameById.get(song.grooveId) ?? song.grooveId;
                    return (
                      <tr key={song.id}>
                        <td className="min-w-52 px-4 py-3.5 align-top">
                          <p className="line-clamp-2 text-sm font-medium text-pretty text-foreground">
                            {song.title}
                          </p>
                          <p className="mt-0.5 text-xs text-pretty text-muted">
                            {song.artist}
                            {song.keyNote && song.keyNote !== "—" ? `\u00A0· Tone ${song.keyNote}` : ""}
                            <span className="lg:hidden">{"\u00A0"}· </span>
                            <span className="whitespace-nowrap tabular-nums lg:hidden">{song.bpm} BPM</span>
                          </p>
                          {song.structureNote ? (
                            <p className="mt-1 max-w-[55ch] text-xs text-pretty text-muted">
                              {song.structureNote}
                            </p>
                          ) : null}
                        </td>
                        <td className="max-w-36 whitespace-nowrap px-4 py-3.5 align-top text-sm text-foreground">
                          <span className="block truncate" title={grooveName}>
                            {grooveName}
                          </span>
                        </td>
                        <td className="hidden whitespace-nowrap px-4 py-3.5 align-top text-sm font-medium tabular-nums text-foreground lg:table-cell">
                          {song.bpm}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 align-top">
                          <StatusBadge tone={meta.tone} label={meta.label} />
                        </td>
                        <td className="whitespace-nowrap px-2 py-2.5 text-right align-top">
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => onPracticeSong(song)}
                              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-2.5 text-xs font-medium text-foreground outline-hidden transition-colors hover:bg-button-hover"
                            >
                              <Play className="size-3.5" aria-hidden="true" />
                              Tập bài
                            </button>
                            <RowActionMenu
                              song={song}
                              onEdit={() => {
                                setEditingSong(song);
                                setModalOpen(true);
                              }}
                              onChangeStatus={(nextStatus) =>
                                onUpdateSong(song.id, { status: nextStatus })
                              }
                              onRequestDelete={() => setSongToDelete(song)}
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Danh sách dòng mobile (< sm) */}
            <ul className="divide-y divide-border sm:hidden">
              {filteredSongs.map((song) => {
                const meta = SONG_STATUS_META[song.status];
                const grooveName = grooveNameById.get(song.grooveId) ?? song.grooveId;
                return (
                  <li key={song.id} className="space-y-2.5 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-sm font-medium text-pretty text-foreground">
                          {song.title}
                        </p>
                        <p className="mt-0.5 text-xs text-pretty text-muted">
                          {song.artist}
                          {"\u00A0· "}
                          <span className="whitespace-nowrap">{grooveName}</span>
                          {"\u00A0· "}
                          <span className="whitespace-nowrap tabular-nums font-medium text-foreground">
                            {song.bpm} BPM
                          </span>
                        </p>
                      </div>
                      <StatusBadge tone={meta.tone} label={meta.label} />
                    </div>

                    {song.structureNote ? (
                      <p className="text-xs text-pretty text-muted">{song.structureNote}</p>
                    ) : null}

                    <div className="flex items-center justify-between pt-1">
                      <button
                        type="button"
                        onClick={() => onPracticeSong(song)}
                        className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-foreground outline-hidden transition-colors hover:bg-button-hover"
                      >
                        <Play className="size-3.5" aria-hidden="true" />
                        Tập bài này
                      </button>

                      <RowActionMenu
                        song={song}
                        onEdit={() => {
                          setEditingSong(song);
                          setModalOpen(true);
                        }}
                        onChangeStatus={(nextStatus) =>
                          onUpdateSong(song.id, { status: nextStatus })
                        }
                        onRequestDelete={() => setSongToDelete(song)}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>

            <footer className="flex items-center justify-between border-t border-border px-4 py-3 text-xs tabular-nums text-muted">
              <span>{filteredSongs.length} bài hát</span>
              <span>
                {filteredSongs.filter((s) => s.status === "band-ready").length} bài chắc tay đi band
              </span>
            </footer>
          </>
        )}
      </div>

      <SongFormModal
        open={modalOpen}
        editingSong={editingSong}
        onClose={() => setModalOpen(false)}
        onSave={(payload) => {
          if (editingSong) {
            onUpdateSong(editingSong.id, payload);
          } else {
            onAddSong(payload);
          }
        }}
      />

      <ConfirmDialog
        open={songToDelete !== null}
        title="Xoá bài hát?"
        subjectName={songToDelete?.title ?? ""}
        description="cùng ghi chú chuyển đoạn sẽ bị xoá khỏi sổ tay của bạn."
        confirmLabel="Xoá bài hát"
        tone="danger"
        onCancel={() => setSongToDelete(null)}
        onConfirm={() => {
          if (songToDelete) {
            onDeleteSong(songToDelete.id);
          }
          setSongToDelete(null);
          requestAnimationFrame(() => {
            addSongBtnRef.current?.focus();
          });
        }}
      />
    </div>
  );
}
