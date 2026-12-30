import { useEffect, useState } from "react";

export function useLocalStorageState<T>(
  key: string,
  defaultValue: T,
  sanitize?: (raw: unknown) => T
) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw !== null) {
        const parsed: unknown = JSON.parse(raw);
        return sanitize ? sanitize(parsed) : (parsed as T);
      }
    } catch {
      // Bỏ qua lỗi đọc hoặc dữ liệu hỏng trong storage và quay về mặc định
    }
    return defaultValue;
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Bỏ qua nếu bộ nhớ trình duyệt bị chặn hoặc đầy
    }
  }, [key, value]);

  return [value, setValue] as const;
}
