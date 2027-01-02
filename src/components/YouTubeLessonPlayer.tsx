import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";

interface YTPlayerInstance {
  destroy: () => void;
  cueVideoById: (args: { videoId: string; startSeconds?: number }) => void;
  loadVideoById: (args: { videoId: string; startSeconds?: number }) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  setPlaybackRate: (rate: number) => void;
  setVolume: (volume: number) => void;
  getPlayerState: () => number;
  getPlaylist: () => string[] | null;
  mute: () => void;
}

interface YTNamespace {
  Player: new (
    element: HTMLElement | string,
    options: {
      videoId?: string;
      width?: string | number;
      height?: string | number;
      host?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (e: { target: YTPlayerInstance }) => void;
        onStateChange?: (e: { data: number; target: YTPlayerInstance }) => void;
        onError?: (e: { data: number }) => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState: {
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<YTNamespace> | null = null;

export function loadYouTubeIframeApi(): Promise<YTNamespace> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Chỉ hỗ trợ trên trình duyệt."));
  }
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<YTNamespace>((resolve, reject) => {
    const timeoutId = window.setTimeout(() => {
      ytApiPromise = null;
      reject(new Error("Không tải được YouTube Player API. Kiểm tra lại kết nối mạng hoặc trình chặn quảng cáo."));
    }, 10000);

    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeoutId);
      if (prevCallback) prevCallback();
      if (window.YT?.Player) {
        resolve(window.YT);
      } else {
        ytApiPromise = null;
        reject(new Error("YouTube Player API không khởi tạo được."));
      }
    };

    if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.onerror = () => {
        window.clearTimeout(timeoutId);
        ytApiPromise = null;
        reject(new Error("Không thể tải YouTube IFrame API."));
      };
      document.head.appendChild(script);
    }
  });

  return ytApiPromise;
}

/**
 * Quét toàn bộ danh sách mã video trong 1 Playlist YouTube (hỗ trợ cả Playlist Unlisted / Không công khai)
 * trực tiếp bằng YouTube IFrame Player API mà không cần Google API Key.
 */
export async function extractYouTubePlaylistVideoIds(playlistId: string): Promise<string[]> {
  const YT = await loadYouTubeIframeApi();

  return new Promise<string[]>((resolve, reject) => {
    const hostDiv = document.createElement("div");
    hostDiv.style.position = "fixed";
    hostDiv.style.left = "-9999px";
    hostDiv.style.top = "-9999px";
    hostDiv.style.width = "200px";
    hostDiv.style.height = "120px";
    hostDiv.style.opacity = "0";
    hostDiv.style.pointerEvents = "none";
    const mountDiv = document.createElement("div");
    hostDiv.appendChild(mountDiv);
    document.body.appendChild(hostDiv);

    let player: YTPlayerInstance | null = null;
    let pollId: number | null = null;
    let settled = false;

    const cleanup = () => {
      if (pollId !== null) window.clearInterval(pollId);
      try {
        player?.destroy();
      } catch {
        // Ignore cleanup errors
      }
      hostDiv.remove();
    };

    const finish = (ids: string[]) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      cleanup();
      resolve(ids);
    };

    const fail = (msg: string) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      cleanup();
      reject(new Error(msg));
    };

    const timeoutId = window.setTimeout(() => {
      fail(
        "Không đọc được danh sách video từ Playlist. Hãy kiểm tra Playlist đang để chế độ Không công khai (Unlisted) hoặc Công khai (Public), không để Riêng tư (Private)."
      );
    }, 9500);

    const tryReadIds = (inst: YTPlayerInstance) => {
      try {
        const list = inst.getPlaylist();
        if (Array.isArray(list) && list.length > 0) {
          finish(Array.from(new Set(list.filter((id) => typeof id === "string" && id.length === 11))));
        }
      } catch {
        // Chờ player sẵn sàng
      }
    };

    player = new YT.Player(mountDiv, {
      width: 200,
      height: 120,
      playerVars: {
        listType: "playlist",
        list: playlistId,
        autoplay: 0,
        controls: 0,
      },
      events: {
        onReady: (e) => {
          try {
            e.target.mute();
          } catch {
            // Ignore
          }
          tryReadIds(e.target);
          pollId = window.setInterval(() => tryReadIds(e.target), 220);
        },
        onStateChange: (e) => {
          tryReadIds(e.target);
        },
        onError: () => {
          fail(
            "YouTube từ chối phát Playlist này (thường do Playlist đang để Riêng tư hoặc tắt quyền nhúng)."
          );
        },
      },
    });
  });
}

export interface YouTubePlayerHandle {
  seekTo: (seconds: number, playAfter?: boolean) => void;
  setPlaybackRate: (rate: number) => void;
  setVolume: (volume: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  play: () => void;
  pause: () => void;
}

interface YouTubeLessonPlayerProps {
  videoId: string;
  initialPositionSec: number;
  playbackRate: number;
  volume?: number;
  context?: "lesson" | "song";
  loopA: number | null;
  loopB: number | null;
  loopEnabled: boolean;
  onTimeUpdate: (currentSec: number, durationSec: number) => void;
  onPersistPosition: (videoId: string, currentSec: number) => void;
  onPlayStateChange?: (isPlaying: boolean) => void;
  className?: string;
}

export const YouTubeLessonPlayer = forwardRef<YouTubePlayerHandle, YouTubeLessonPlayerProps>(
  function YouTubeLessonPlayer(
    {
      videoId,
      initialPositionSec,
      playbackRate,
      volume = 100,
      context = "lesson",
      loopA,
      loopB,
      loopEnabled,
      onTimeUpdate,
      onPersistPosition,
      onPlayStateChange,
      className,
    },
    ref
  ) {
    const containerRef = useRef<HTMLDivElement>(null);
    const playerRef = useRef<YTPlayerInstance | null>(null);
    const readyRef = useRef(false);
    const pendingPlayRef = useRef(false);
    const loadedVideoIdRef = useRef<string>("");
    const targetVideoRef = useRef({ videoId, initialPositionSec });
    targetVideoRef.current = { videoId, initialPositionSec };
    const [isPlayerReady, setIsPlayerReady] = useState(false);
    const [playerError, setPlayerError] = useState<string>("");

    const latestPropsRef = useRef({
      playbackRate,
      volume,
      context,
      loopA,
      loopB,
      loopEnabled,
      onTimeUpdate,
      onPersistPosition,
      onPlayStateChange,
    });
    latestPropsRef.current = {
      playbackRate,
      volume,
      context,
      loopA,
      loopB,
      loopEnabled,
      onTimeUpdate,
      onPersistPosition,
      onPlayStateChange,
    };

    useImperativeHandle(ref, () => ({
      seekTo(seconds: number, playAfter = true) {
        const p = playerRef.current;
        if (!p || !readyRef.current) return;
        const clamped = Math.max(0, seconds);
        p.seekTo(clamped, true);
        if (playAfter) p.playVideo();
      },
      setPlaybackRate(rate: number) {
        const p = playerRef.current;
        if (!p || !readyRef.current) return;
        try {
          p.setPlaybackRate(rate);
        } catch {
          // Ignore unsupported rate
        }
      },
      setVolume(nextVol: number) {
        const p = playerRef.current;
        if (!p || !readyRef.current) return;
        try {
          p.setVolume(Math.max(0, Math.min(100, Math.round(nextVol))));
        } catch {
          // Ignore
        }
      },
      getCurrentTime() {
        const p = playerRef.current;
        if (!p || !readyRef.current) return 0;
        try {
          return p.getCurrentTime() || 0;
        } catch {
          return 0;
        }
      },
      getDuration() {
        const p = playerRef.current;
        if (!p || !readyRef.current) return 0;
        try {
          return p.getDuration() || 0;
        } catch {
          return 0;
        }
      },
      play() {
        const p = playerRef.current;
        if (p && readyRef.current) {
          pendingPlayRef.current = false;
          p.playVideo();
        } else {
          pendingPlayRef.current = true;
        }
      },
      pause() {
        pendingPlayRef.current = false;
        const p = playerRef.current;
        if (p && readyRef.current) p.pauseVideo();
      },
    }));

    // Khởi tạo YT.Player 1 lần và giữ sống khi đổi bài
    useEffect(() => {
      let cancelled = false;
      const host = containerRef.current;
      if (!host) return;

      setPlayerError("");

      const mountTarget = document.createElement("div");
      mountTarget.className = "h-full w-full";
      host.innerHTML = "";
      host.appendChild(mountTarget);

      let pollTimer: number | null = null;
      let lastSavedSec = -1;
      let lastSaveAt = 0;

      loadYouTubeIframeApi()
        .then((YT) => {
          if (cancelled) return;
          loadedVideoIdRef.current = videoId;
          playerRef.current = new YT.Player(mountTarget, {
            width: "100%",
            height: "100%",
            videoId,
            playerVars: {
              rel: 0,
              modestbranding: 1,
              playsinline: 1,
              start: Math.max(0, Math.floor(initialPositionSec)),
            },
            events: {
              onReady: (e) => {
                if (cancelled) return;
                readyRef.current = true;
                setIsPlayerReady(true);
                try {
                  if (loadedVideoIdRef.current !== targetVideoRef.current.videoId) {
                    loadedVideoIdRef.current = targetVideoRef.current.videoId;
                    e.target.cueVideoById({
                      videoId: targetVideoRef.current.videoId,
                      startSeconds: Math.max(0, Math.floor(targetVideoRef.current.initialPositionSec)),
                    });
                  }
                  e.target.setPlaybackRate(latestPropsRef.current.playbackRate);
                  e.target.setVolume(Math.max(0, Math.min(100, Math.round(latestPropsRef.current.volume))));
                  const dur = e.target.getDuration() || 0;
                  latestPropsRef.current.onTimeUpdate(targetVideoRef.current.initialPositionSec, dur);
                  if (pendingPlayRef.current) {
                    pendingPlayRef.current = false;
                    e.target.playVideo();
                  }
                } catch {
                  // Ignore
                }
              },
              onStateChange: (e) => {
                if (cancelled) return;
                const lp = latestPropsRef.current;
                if (e.data === YT.PlayerState.ENDED && lp.loopEnabled && lp.loopA !== null) {
                  try {
                    e.target.seekTo(lp.loopA, true);
                    e.target.playVideo();
                    return;
                  } catch {
                    // Ignore
                  }
                }
                const playing = e.data === YT.PlayerState.PLAYING;
                lp.onPlayStateChange?.(playing);
                if (playing) {
                  try {
                    e.target.setPlaybackRate(lp.playbackRate);
                  } catch {
                    // Ignore
                  }
                } else if (e.data === YT.PlayerState.PAUSED) {
                  try {
                    const t = Math.floor(e.target.getCurrentTime() || 0);
                    if (loadedVideoIdRef.current) {
                      lp.onPersistPosition(loadedVideoIdRef.current, t);
                    }
                  } catch {
                    // Ignore
                  }
                }
              },
              onError: (e) => {
                if (cancelled) return;
                pendingPlayRef.current = false;
                latestPropsRef.current.onPlayStateChange?.(false);
                const isSongCtx = latestPropsRef.current.context === "song";
                if (e.data === 101 || e.data === 150) {
                  setPlayerError(
                    isSongCtx
                      ? "Video nhạc này đang bị chủ kênh tắt quyền nhúng trên web. Hãy bấm 'Đổi link Beat' sang bản Acoustic khác hoặc mở trực tiếp trên YouTube."
                      : "Video này đang bị tắt quyền nhúng trên YouTube. Hãy vào YouTube Studio bật 'Cho phép nhúng' và để chế độ Không công khai (Unlisted)."
                  );
                } else if (e.data === 100) {
                  setPlayerError(
                    isSongCtx
                      ? "Không tìm thấy video nhạc này hoặc video đã bị ẩn. Hãy bấm 'Đổi link Beat' sang link YouTube khác."
                      : "Không tìm thấy video hoặc video đang để Riêng tư (Private). Đổi sang Không công khai (Unlisted) để xem trên web."
                  );
                } else {
                  setPlayerError("Không phát được video YouTube này. Hãy kiểm tra lại đường dẫn.");
                }
              },
            },
          });

          pollTimer = window.setInterval(() => {
            const p = playerRef.current;
            if (!p || !readyRef.current) return;
            try {
              const curr = p.getCurrentTime() || 0;
              const dur = p.getDuration() || 0;
              const lp = latestPropsRef.current;
              lp.onTimeUpdate(curr, dur);

              // Thực thi lặp đoạn A -> B chính xác
              if (
                lp.loopEnabled &&
                lp.loopA !== null &&
                lp.loopB !== null &&
                lp.loopB > lp.loopA + 0.4 &&
                curr >= lp.loopB
              ) {
                p.seekTo(lp.loopA, true);
                return;
              }

              // Lưu vị trí đang xem dở mỗi 3 giây khi đang phát
              const now = Date.now();
              const rounded = Math.floor(curr);
              if (
                p.getPlayerState() === YT.PlayerState.PLAYING &&
                rounded !== lastSavedSec &&
                now - lastSaveAt >= 3000 &&
                loadedVideoIdRef.current
              ) {
                lastSavedSec = rounded;
                lastSaveAt = now;
                lp.onPersistPosition(loadedVideoIdRef.current, rounded);
              }
            } catch {
              // Ignore transient YT API errors
            }
          }, 150);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setPlayerError(
            err instanceof Error ? err.message : "Không tải được trình phát YouTube."
          );
        });

      return () => {
        cancelled = true;
        pendingPlayRef.current = false;
        const p = playerRef.current;
        if (p && readyRef.current && loadedVideoIdRef.current) {
          try {
            const finalSec = Math.floor(p.getCurrentTime() || 0);
            if (finalSec > 0) {
              latestPropsRef.current.onPersistPosition(loadedVideoIdRef.current, finalSec);
            }
          } catch {
            // Ignore
          }
        }
        latestPropsRef.current.onPlayStateChange?.(false);
        readyRef.current = false;
        if (pollTimer !== null) window.clearInterval(pollTimer);
        try {
          p?.destroy();
        } catch {
          // Ignore
        }
        playerRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Chuyển bài mượt không cần dựng lại iframe (và lưu lại giây cuối của bài cũ)
    useEffect(() => {
      const p = playerRef.current;
      if (!p || !readyRef.current) return;
      if (loadedVideoIdRef.current === videoId) return;
      const prevVideoId = loadedVideoIdRef.current;
      if (prevVideoId) {
        try {
          const prevSec = Math.floor(p.getCurrentTime() || 0);
          if (prevSec > 0) {
            latestPropsRef.current.onPersistPosition(prevVideoId, prevSec);
          }
        } catch {
          // Ignore
        }
      }
      loadedVideoIdRef.current = videoId;
      pendingPlayRef.current = false;
      latestPropsRef.current.onPlayStateChange?.(false);
      setPlayerError("");
      try {
        p.cueVideoById({
          videoId,
          startSeconds: Math.max(0, Math.floor(initialPositionSec)),
        });
        p.setPlaybackRate(playbackRate);
        p.setVolume(Math.max(0, Math.min(100, Math.round(latestPropsRef.current.volume))));
      } catch {
        // Ignore
      }
    }, [videoId, initialPositionSec, playbackRate]);

    // Đồng bộ tốc độ phát tức thì
    useEffect(() => {
      const p = playerRef.current;
      if (!p || !readyRef.current) return;
      try {
        p.setPlaybackRate(playbackRate);
      } catch {
        // Ignore
      }
    }, [playbackRate]);

    // Đồng bộ âm lượng tức thì
    useEffect(() => {
      const p = playerRef.current;
      if (!p || !readyRef.current) return;
      try {
        p.setVolume(Math.max(0, Math.min(100, Math.round(volume))));
      } catch {
        // Ignore
      }
    }, [volume]);

    return (
      <div className={`relative aspect-video w-full overflow-hidden rounded-xl bg-black ${className ?? ""}`}>
        <div ref={containerRef} className="h-full w-full" />
        {!isPlayerReady && !playerError ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/80 px-3 text-center text-xs text-white/75">
            Đang kết nối YouTube...
          </div>
        ) : null}
        {playerError ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/85 p-6 text-center text-white">
            <p className="max-w-md text-sm font-medium leading-6">{playerError}</p>
            <a
              href={`https://www.youtube.com/watch?v=${videoId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex h-9 items-center rounded-lg bg-primary px-4 text-xs font-medium text-primary-foreground outline-hidden hover:bg-primary-hover"
            >
              Mở trực tiếp trên YouTube
            </a>
          </div>
        ) : null}
      </div>
    );
  }
);
