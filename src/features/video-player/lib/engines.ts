"use client";

/**
 * Playback engines behind <VideoPlayer>. Each one wraps a different element
 * (the YouTube IFrame Player API, or a native <video>) in the same small
 * interface, so the controls never care which one is playing.
 */

export type EngineStatus = "loading" | "ready" | "playing" | "paused" | "buffering" | "ended" | "error";

export interface EngineEvents {
  onStatus(status: EngineStatus): void;
  /** A message the viewer can act on; `external` is a link that will still play the video. */
  onError(message: string, external?: string): void;
  /** Caption or quality availability changed. */
  onCapabilities(): void;
}

export interface Engine {
  play(): Promise<boolean>;
  pause(): void;
  seek(t: number): void;
  time(): number;
  duration(): number;
  /** Fraction [0,1] of the video already downloaded. */
  buffered(): number;
  setRate(r: number): void;
  /** 0–100. */
  setVolume(v: number): void;
  volume(): number;
  setMuted(m: boolean): void;
  muted(): boolean;
  qualities(): string[];
  quality(): string;
  setQuality(q: string): void;
  hasCaptions(): boolean;
  /** Captions currently on screen (some channels turn them on by default). */
  captionsShowing(): boolean;
  setCaptions(on: boolean): void;
  /** A stable id for resume storage (changes inside a YouTube playlist). */
  mediaId(): string;
  /** Native <video> only: picture in picture. */
  video(): HTMLVideoElement | null;
  destroy(): void;
}

// ─── YouTube ───────────────────────────────────────────────────────────────

interface YTPlayer {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(s: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  getVideoLoadedFraction(): number;
  getPlayerState(): number;
  setPlaybackRate(r: number): void;
  setVolume(v: number): void;
  getVolume(): number;
  mute(): void;
  unMute(): void;
  isMuted(): boolean;
  getAvailableQualityLevels?(): string[];
  getPlaybackQuality?(): string;
  setPlaybackQuality?(q: string): void;
  getOptions?(module?: string): string[];
  getOption?(module: string, option: string): unknown;
  setOption?(module: string, option: string, value: unknown): void;
  loadModule?(module: string): void;
  unloadModule?(module: string): void;
  getVideoData?(): { video_id?: string };
  getIframe(): HTMLIFrameElement;
  destroy(): void;
}

declare global {
  interface Window {
    YT?: {
      Player: new (el: HTMLElement, opts: Record<string, unknown>) => YTPlayer;
      PlayerState: { UNSTARTED: number; ENDED: number; PLAYING: number; PAUSED: number; BUFFERING: number; CUED: number };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiPromise: Promise<void> | null = null;
function loadYouTubeApi(): Promise<void> {
  if (window.YT?.Player) return Promise.resolve();
  if (!apiPromise) {
    apiPromise = new Promise((resolve, reject) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        prev?.();
        resolve();
      };
      const s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api";
      s.async = true;
      s.onerror = () => {
        apiPromise = null;
        reject(new Error("YouTube didn't load"));
      };
      document.head.appendChild(s);
    });
  }
  return apiPromise;
}

/**
 * Size the YouTube frame to the 16:9 box the video fills inside its host, plus
 * 4rem above and below. The video still fills the box exactly, and YouTube's
 * own title bar, logo and "More videos" strip land in the host's clipped overflow.
 * Browsers without container query units keep a plain full-size frame.
 */
function fitFrame(iframe: HTMLIFrameElement | null | undefined) {
  if (!iframe) return;
  const st = iframe.style;
  st.position = "absolute";
  st.left = "50%";
  st.top = "50%";
  st.transform = "translate(-50%, -50%)";
  st.border = "0";
  st.width = "100%";
  st.height = "100%";
  const box = "min(100cqw, calc(100cqh * 16 / 9))";
  st.width = box;
  st.height = `calc(${box} * 9 / 16 + 8rem)`;
}

const YT_ERRORS: Record<number, string> = {
  2: "This video link is broken.",
  5: "Your browser can't play this video.",
  100: "This video was removed or made private.",
  101: "The owner only allows this video on YouTube.",
  150: "The owner only allows this video on YouTube.",
};

export function createYouTubeEngine(
  host: HTMLElement,
  opts: { videoId?: string; playlistId?: string; start: number; autoplay: boolean },
  ev: EngineEvents
): Engine {
  let player: YTPlayer | null = null;
  let ready = false;
  let destroyed = false;
  let captionsOn = false;
  let captionTracks: { languageCode: string }[] = [];
  let currentId = opts.videoId ?? opts.playlistId ?? "";
  const mount = document.createElement("div");
  host.appendChild(mount);

  const refreshCaptions = () => {
    if (!player?.getOptions) return;
    try {
      const modules = player.getOptions();
      const list = modules.includes("captions")
        ? (player.getOption?.("captions", "tracklist") as { languageCode: string }[] | undefined)
        : undefined;
      // The track list is empty until the captions module loads once; "captions" in the
      // options list alone already means the video has a track.
      captionTracks = Array.isArray(list) && list.length ? list : modules.includes("captions") ? [{ languageCode: "" }] : [];
    } catch {
      captionTracks = [];
    }
    ev.onCapabilities();
  };

  loadYouTubeApi()
    .then(() => {
      if (destroyed || !window.YT) return;
      const playerVars: Record<string, unknown> = {
        controls: 0,
        disablekb: 1,
        fs: 0,
        rel: 0,
        modestbranding: 1,
        playsinline: 1,
        iv_load_policy: 3,
        cc_load_policy: 0,
        enablejsapi: 1,
        origin: window.location.origin,
        autoplay: opts.autoplay ? 1 : 0,
        start: Math.floor(opts.start),
      };
      if (opts.playlistId) {
        playerVars.listType = "playlist";
        playerVars.list = opts.playlistId;
      }
      player = new window.YT.Player(mount, {
        ...(opts.videoId ? { videoId: opts.videoId } : {}),
        host: "https://www.youtube-nocookie.com",
        playerVars,
        events: {
          onReady: () => {
            if (destroyed) return;
            ready = true;
            // A playlist starts with its first video cued; resume and posters key on that video.
            const cued = player?.getVideoData?.()?.video_id;
            if (cued) currentId = cued;
            // The controls own the frame; screen readers should not land inside it.
            const iframe = player?.getIframe();
            if (iframe) {
              iframe.setAttribute("tabindex", "-1");
              iframe.setAttribute("title", "Video");
              fitFrame(iframe);
            }
            ev.onStatus("ready");
            refreshCaptions();
          },
          onApiChange: refreshCaptions,
          onStateChange: (e: { data: number }) => {
            const S = window.YT?.PlayerState;
            if (!S) return;
            const id = player?.getVideoData?.()?.video_id;
            if (id && id !== currentId) {
              currentId = id;
              ev.onCapabilities();
            }
            if (e.data === S.PLAYING) ev.onStatus("playing");
            else if (e.data === S.PAUSED) ev.onStatus("paused");
            else if (e.data === S.BUFFERING) ev.onStatus("buffering");
            else if (e.data === S.ENDED) ev.onStatus("ended");
            else if (e.data === S.CUED) ev.onStatus("ready");
          },
          onPlaybackQualityChange: () => ev.onCapabilities(),
          onError: (e: { data: number }) => {
            const msg = YT_ERRORS[e.data] ?? "This video can't be played right now.";
            const id = player?.getVideoData?.()?.video_id || opts.videoId;
            const external =
              id && (e.data === 101 || e.data === 150 || e.data === 5)
                ? `https://www.youtube.com/watch?v=${id}`
                : undefined;
            ev.onError(msg, external);
          },
        },
      });
      fitFrame(host.querySelector("iframe"));
    })
    .catch(() => ev.onError("YouTube didn't load. Check your connection and try again."));

  const call = <T>(fn: (p: YTPlayer) => T, fallback: T): T => {
    if (!player || !ready) return fallback;
    try {
      return fn(player);
    } catch {
      return fallback;
    }
  };

  return {
    play: async () => {
      call((p) => p.playVideo(), undefined);
      return ready;
    },
    pause: () => call((p) => p.pauseVideo(), undefined),
    seek: (t) => call((p) => p.seekTo(Math.max(0, t), true), undefined),
    time: () => call((p) => p.getCurrentTime(), 0),
    duration: () => call((p) => p.getDuration(), 0),
    buffered: () => call((p) => p.getVideoLoadedFraction(), 0),
    setRate: (r) => call((p) => p.setPlaybackRate(r), undefined),
    setVolume: (v) => call((p) => p.setVolume(v), undefined),
    volume: () => call((p) => p.getVolume(), 100),
    setMuted: (m) => call((p) => (m ? p.mute() : p.unMute()), undefined),
    muted: () => call((p) => p.isMuted(), false),
    // YouTube mostly picks quality itself now; the menu shows only when it reports a choice.
    qualities: () =>
      call((p) => (p.getAvailableQualityLevels?.() ?? []).filter((q) => q !== "auto"), [] as string[]),
    quality: () => call((p) => p.getPlaybackQuality?.() ?? "auto", "auto"),
    setQuality: (q) => call((p) => p.setPlaybackQuality?.(q), undefined),
    hasCaptions: () => captionTracks.length > 0,
    captionsShowing: () =>
      call((p) => {
        const t = p.getOption?.("captions", "track") as { languageCode?: string } | undefined;
        return Boolean(t?.languageCode);
      }, false),
    setCaptions: (on) =>
      call((p) => {
        captionsOn = on;
        if (on) {
          p.loadModule?.("captions");
          const lang = captionTracks.find((t) => t.languageCode)?.languageCode;
          if (lang) p.setOption?.("captions", "track", { languageCode: lang });
          // Tracks become known once the module has loaded.
          setTimeout(() => {
            if (captionsOn) refreshCaptions();
          }, 800);
        } else {
          p.unloadModule?.("captions");
        }
      }, undefined),
    mediaId: () => currentId,
    video: () => null,
    destroy: () => {
      destroyed = true;
      try {
        player?.destroy();
      } catch {}
      player = null;
      mount.remove();
    },
  };
}

// ─── Native <video> ────────────────────────────────────────────────────────

export function createNativeEngine(
  video: HTMLVideoElement,
  opts: { id: string; start: number },
  ev: EngineEvents
): Engine {
  let startApplied = false;
  const on = <K extends keyof HTMLVideoElementEventMap>(type: K, fn: () => void) => {
    video.addEventListener(type, fn);
    return () => video.removeEventListener(type, fn);
  };
  const offs = [
    on("loadedmetadata", () => {
      if (!startApplied && opts.start > 0 && opts.start < (video.duration || Infinity)) {
        video.currentTime = opts.start;
      }
      startApplied = true;
      ev.onStatus(video.paused ? "ready" : "playing");
      ev.onCapabilities();
    }),
    on("playing", () => ev.onStatus("playing")),
    on("pause", () => ev.onStatus(video.ended ? "ended" : "paused")),
    on("waiting", () => ev.onStatus("buffering")),
    on("ended", () => ev.onStatus("ended")),
    on("error", () => ev.onError("This video couldn't be loaded. Check your connection and try again.")),
  ];
  const tracksChanged = () => ev.onCapabilities();
  video.textTracks.addEventListener?.("addtrack", tracksChanged);
  if (video.readyState >= 1) {
    startApplied = true;
    if (opts.start > 0) video.currentTime = opts.start;
    ev.onStatus("ready");
  }

  const captionTracks = () =>
    Array.from(video.textTracks).filter((t) => t.kind === "captions" || t.kind === "subtitles");

  return {
    play: () =>
      video.play().then(
        () => true,
        () => false
      ),
    pause: () => video.pause(),
    seek: (t) => {
      video.currentTime = Math.max(0, t);
    },
    time: () => video.currentTime || 0,
    duration: () => (Number.isFinite(video.duration) ? video.duration : 0),
    buffered: () => {
      const d = video.duration;
      if (!Number.isFinite(d) || d <= 0) return 0;
      const b = video.buffered;
      const t = video.currentTime;
      for (let i = 0; i < b.length; i++) if (b.start(i) <= t && t <= b.end(i)) return b.end(i) / d;
      return b.length ? b.end(b.length - 1) / d : 0;
    },
    setRate: (r) => {
      video.playbackRate = r;
    },
    setVolume: (v) => {
      // iOS ignores this (hardware buttons only); the UI hides the slider there.
      video.volume = Math.min(1, Math.max(0, v / 100));
    },
    volume: () => Math.round(video.volume * 100),
    setMuted: (m) => {
      video.muted = m;
    },
    muted: () => video.muted,
    qualities: () => [],
    quality: () => "auto",
    setQuality: () => {},
    hasCaptions: () => captionTracks().length > 0,
    captionsShowing: () => captionTracks().some((t) => t.mode === "showing"),
    setCaptions: (onOff) => {
      const tracks = captionTracks();
      tracks.forEach((t, i) => {
        t.mode = onOff && i === 0 ? "showing" : "hidden";
      });
    },
    mediaId: () => opts.id,
    video: () => video,
    destroy: () => {
      for (const off of offs) off();
      video.textTracks.removeEventListener?.("addtrack", tracksChanged);
    },
  };
}

/** Labels for YouTube's quality ids. */
export const QUALITY_LABELS: Record<string, string> = {
  highres: "4K+",
  hd2160: "2160p",
  hd1440: "1440p",
  hd1080: "1080p",
  hd720: "720p",
  large: "480p",
  medium: "360p",
  small: "240p",
  tiny: "144p",
  auto: "Auto",
};
