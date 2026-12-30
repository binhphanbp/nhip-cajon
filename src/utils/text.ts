import type { NotationMode, StepCell } from "../types/cajon";

/**
 * Chuẩn hóa chuỗi tiếng Việt về chữ thường không dấu (giữ nguyên chữ số & khoảng trắng gọn)
 * để tìm kiếm "noi nay", "sau tim", "bon chu lam", "co ban" khớp chính xác.
 */
export function normalizeVietnamese(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function matchesVietnameseQuery(target: string, rawQuery: string): boolean {
  const q = normalizeVietnamese(rawQuery);
  if (!q) return true;
  return normalizeVietnamese(target).includes(q);
}

/**
 * Kiểm tra và chuẩn hóa URL nhạc mẫu (chỉ chấp nhận http:// hoặc https://).
 */
export function normalizeAndValidateUrl(raw: string): { value: string; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { value: "" };

  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && !/^https?:/i.test(trimmed)) {
    return {
      value: trimmed,
      error: "Chỉ hỗ trợ đường dẫn bắt đầu bằng http:// hoặc https://.",
    };
  }

  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (!parsed.hostname || (!parsed.hostname.includes(".") && parsed.hostname !== "localhost")) {
      return {
        value: trimmed,
        error: "Đường dẫn chưa đúng định dạng (ví dụ: https://youtube.com/...).",
      };
    }
    return { value: parsed.toString() };
  } catch {
    return {
      value: trimmed,
      error: "Đường dẫn chưa đúng định dạng (ví dụ: https://youtube.com/...).",
    };
  }
}

export function formatStepCellToken(cell: StepCell, mode: NotationMode): string {
  const hand = cell.hand ? `(${cell.hand})` : "";
  if (cell.bass > 0 && cell.snare > 0) {
    return mode === "coro" ? "B+S" : "Bùm+Chát";
  }
  if (cell.bass > 0) {
    return mode === "coro" ? `B${hand}` : "Bùm";
  }
  if (cell.snare > 0) {
    return mode === "coro" ? `S${hand}` : "Chát";
  }
  if (cell.ghost > 0) {
    return mode === "coro" ? `g${hand}` : "tíc";
  }
  return "·";
}

export function formatStepsNotation(steps: StepCell[], mode: NotationMode): string {
  return steps.map((cell) => formatStepCellToken(cell, mode)).join(" ");
}
