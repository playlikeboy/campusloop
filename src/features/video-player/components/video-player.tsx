"use client";

import {
  Captions,
  CaptionsOff,
  CircleAlert,
  ExternalLink,
  Loader2,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  RotateCwSquare,
  Settings2,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  forwardRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import {
  clampTime,
  clearResume,
  formatSpeed,
  formatTime,
  fractionAt,
  pickStart,
  readResume,
  SKIP_SECONDS,
  SPEEDS,
  spokenTime,
  stepSpeed,
  tapZone,
  writeResume,
} from "@/lib/video-player/logic";
import { cn } from "@/lib/utils";
import {
  createNativeEngine,
  createYouTubeEngine,
  type Engine,
  type EngineStatus,
  QUALITY_LABELS,
} from "@/features/video-player/lib/engines";

export type VideoSource =
  | { kind: "youtube"; videoId?: string; playlistId?: string }
  | { kind: "file"; src: string; poster?: string; tracks?: { src: string; srclang: string; label: string }[] };

export interface VideoPlayerHandle {
  currentTime(): number;
  seek(sec: number): void;
  togglePlay(): void;
  setRate(rate: number): void;
}

interface Props {
  source: VideoSource;
  /** Names the player for assistive tech ("Video: <title>"). */
  title: string;
  /** Explicit start, such as a ?t= link or a note's timestamp. Beats the saved position. */
  startAt?: number;
  /** Used when this device has no saved position, e.g. the server-side lecture position. */
  fallbackStart?: number;
  /** Ask the browser to start on load. Browsers may refuse; the big play button stays. */
  autoplay?: boolean;
  /**
   * "global": shortcuts work anywhere on the page (a dedicated watch page).
   * "focus": only while focus is inside the player (a player among other content).
   */
  keyboard?: "global" | "focus";
  /** Every ~5 s while playing, and once on teardown. */
  onProgress?: (sec: number, duration: number) => void;
  /** Once, at 90% watched. */
  onAlmostDone?: () => void;
  onEnded?: () => void;
  className?: string;
  /** Overlays drawn above the video, such as an "Up next" card. */
  children?: ReactNode;
}

type Menu = null | "speed" | "quality";

const HIDE_AFTER_MS = 2800;
const DOUBLE_TAP_MS = 300;

function store(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function sourceKey(s: VideoSource): string {
  return s.kind === "youtube" ? `yt:${s.videoId ?? `list:${s.playlistId}`}` : `file:${s.src}`;
}

type FsDoc = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => Promise<void> };
type FsEl = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> };
type OrientationWithLock = ScreenOrientation & { lock?: (o: string) => Promise<void>; unlock?: () => void };
type PipVideo = HTMLVideoElement & {
  webkitSupportsPresentationMode?: (m: string) => boolean;
  webkitSetPresentationMode?: (m: string) => void;
  webkitPresentationMode?: string;
};

function fullscreenElement(): Element | null {
  const d = document as FsDoc;
  return d.fullscreenElement ?? d.webkitFullscreenElement ?? null;
}
function canElementFullscreen(el: HTMLElement | null): boolean {
  if (!el) return false;
  const d = document as FsDoc & { webkitFullscreenEnabled?: boolean };
  return Boolean((d.fullscreenEnabled || d.webkitFullscreenEnabled) && (el.requestFullscreen || (el as FsEl).webkitRequestFullscreen));
}

/**
 * The one video player for lectures and study material: YouTube (IFrame Player
 * API, our controls drawn over it) or a native <video>. Tap to show controls,
 * double tap the sides to skip 10 s, speed, captions and quality where the
 * source has them, fullscreen, rotate to landscape, picture in picture for
 * native video, keyboard shortcuts, and a per-video resume point.
 */
export const VideoPlayer = forwardRef<VideoPlayerHandle, Props>(function VideoPlayer(
  {
    source,
    title,
    startAt,
    fallbackStart,
    autoplay = false,
    keyboard = "focus",
    onProgress,
    onAlmostDone,
    onEnded,
    className,
    children,
  },
  ref
) {
  const rootRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const cbs = useRef({ onProgress, onAlmostDone, onEnded });
  cbs.current = { onProgress, onAlmostDone, onEnded };

  const key = sourceKey(source);
  const [status, setStatus] = useState<EngineStatus>("loading");
  const [started, setStarted] = useState(false);
  const [error, setError] = useState<{ message: string; external?: string } | null>(null);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [rate, setRateState] = useState(1);
  const [volume, setVolumeState] = useState(100);
  const [muted, setMutedState] = useState(false);
  const [captionsAvailable, setCaptionsAvailable] = useState(false);
  const [captionsOn, setCaptionsOn] = useState(false);
  const [qualities, setQualities] = useState<string[]>([]);
  const [quality, setQualityState] = useState("auto");
  const [menu, setMenu] = useState<Menu>(null);
  const [visible, setVisible] = useState(true);
  const [scrub, setScrub] = useState<number | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [pseudoFs, setPseudoFs] = useState(false);
  const [rotated, setRotated] = useState(false);
  const [frameTap, setFrameTap] = useState(false);
  const [ripple, setRipple] = useState<{ side: "back" | "forward"; total: number; n: number } | null>(null);
  const [pipSupported, setPipSupported] = useState(false);
  const [coarse, setCoarse] = useState(false);
  const [reload, setReload] = useState(0);
  /** The video actually loaded (differs from the source inside a YouTube playlist). */
  const [mediaId, setMediaId] = useState<string | null>(null);

  const playing = status === "playing" || (status === "buffering" && started);
  const statusRef = useRef(status);
  statusRef.current = status;
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTap = useRef<{ at: number; zone: string }>({ at: 0, zone: "" });
  const rippleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const almostFired = useRef(false);
  const lastReport = useRef(0);
  const orientationLocked = useRef(false);
  /** Right after a seek the engine can still report the old spot; hold the target briefly. */
  const seekHold = useRef<{ until: number; target: number } | null>(null);

  useEffect(() => {
    setCoarse(window.matchMedia("(pointer: coarse)").matches);
  }, []);

  // ── Engine lifecycle ──────────────────────────────────────────────────────
  useEffect(() => {
    setStatus("loading");
    setStarted(false);
    setError(null);
    setTime(0);
    setDuration(0);
    setBuffered(0);
    setCaptionsAvailable(false);
    setCaptionsOn(false);
    setQualities([]);
    setFrameTap(false);
    setMediaId(null);
    almostFired.current = false;
    lastReport.current = 0;

    const id = key;
    const start = pickStart(startAt, readResume(store(), id), fallbackStart);
    const events = {
      onStatus: (s: EngineStatus) => {
        setStatus(s);
        const m = engineRef.current?.mediaId();
        if (m) setMediaId(m);
        if (s === "playing") {
          setStarted(true);
          setFrameTap(false);
        }
        if (s === "ended") {
          const e = engineRef.current;
          if (e) clearResume(store(), resumeIdFor(e, id));
          cbs.current.onEnded?.();
        }
      },
      onError: (message: string, external?: string) => {
        setError({ message, external });
        setStatus("error");
      },
      onCapabilities: () => {
        const e = engineRef.current;
        if (!e) return;
        setCaptionsAvailable(e.hasCaptions());
        setCaptionsOn(e.captionsShowing());
        setQualities(e.qualities());
        setQualityState(e.quality());
      },
    };

    let engine: Engine | null = null;
    if (source.kind === "youtube" && hostRef.current) {
      engine = createYouTubeEngine(
        hostRef.current,
        { videoId: source.videoId, playlistId: source.playlistId, start, autoplay },
        events
      );
    } else if (source.kind === "file" && videoRef.current) {
      engine = createNativeEngine(videoRef.current, { id, start }, events);
      const v = videoRef.current as PipVideo;
      setPipSupported(
        Boolean(document.pictureInPictureEnabled) ||
          Boolean(v.webkitSupportsPresentationMode?.("picture-in-picture"))
      );
      if (autoplay) v.play().catch(() => {});
    }
    engineRef.current = engine;

    return () => {
      const e = engineRef.current;
      if (e) {
        const t = e.time();
        const d = e.duration();
        if (d > 0) {
          cbs.current.onProgress?.(t, d);
          writeResume(store(), resumeIdFor(e, id), t, d);
        }
        e.destroy();
      }
      engineRef.current = null;
    };
    // startAt/fallbackStart/autoplay only matter when a new video loads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, reload]);

  // Apply the chosen speed when an engine becomes ready (YouTube resets it per video).
  useEffect(() => {
    if (status === "ready" || status === "playing") engineRef.current?.setRate(rate);
  }, [status, rate]);

  // ── Clock: position, duration, buffer, resume writes ───────────────────────
  useEffect(() => {
    const iv = setInterval(() => {
      const e = engineRef.current;
      if (!e) return;
      const t = e.time();
      const d = e.duration();
      const hold = seekHold.current;
      if (hold && Date.now() < hold.until && Math.abs(t - hold.target) > 2) {
        // still seeking: keep showing the target
      } else {
        seekHold.current = null;
        setTime((p) => (Math.abs(p - t) > 0.2 ? t : p));
      }
      setDuration((p) => (p !== d ? d : p));
      setBuffered((p) => {
        const b = e.buffered();
        return Math.abs(p - b) > 0.005 ? b : p;
      });
      setMutedState(e.muted());
      setVolumeState(e.volume());
      if (d > 0 && Math.abs(t - lastReport.current) >= 5) {
        lastReport.current = t;
        cbs.current.onProgress?.(t, d);
        writeResume(store(), resumeIdFor(e, key), t, d);
      }
      if (d > 0 && !almostFired.current && t / d >= 0.9) {
        almostFired.current = true;
        cbs.current.onAlmostDone?.();
      }
    }, 250);
    return () => clearInterval(iv);
  }, [key]);

  // Save on tab hide too: mobile browsers often kill the page without unmounting.
  useEffect(() => {
    const save = () => {
      const e = engineRef.current;
      if (!e || document.visibilityState !== "hidden") return;
      const d = e.duration();
      if (d > 0) writeResume(store(), resumeIdFor(e, key), e.time(), d);
    };
    document.addEventListener("visibilitychange", save);
    return () => document.removeEventListener("visibilitychange", save);
  }, [key]);

  // ── Controls visibility ───────────────────────────────────────────────────
  const poke = useCallback(() => {
    setVisible(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setVisible(false), HIDE_AFTER_MS);
  }, []);
  const shown = visible || !playing || menu !== null || scrub !== null;
  useEffect(() => {
    if (playing) poke();
  }, [playing, poke]);
  useEffect(
    () => () => {
      for (const t of [hideTimer.current, tapTimer.current, rippleTimer.current]) if (t) clearTimeout(t);
    },
    []
  );

  // ── Actions ───────────────────────────────────────────────────────────────
  const play = useCallback(async () => {
    const e = engineRef.current;
    if (!e) return;
    await e.play();
    if (source.kind === "youtube" && coarse) {
      // iOS Safari won't start a cross-origin video from a script call. If nothing
      // happened, let the next tap land on YouTube's own frame.
      setTimeout(() => {
        const s = statusRef.current;
        if (engineRef.current === e && s !== "playing" && s !== "buffering" && s !== "error") setFrameTap(true);
      }, 1500);
    }
  }, [source.kind, coarse]);

  const togglePlay = useCallback(() => {
    const e = engineRef.current;
    if (!e) return;
    if (status === "playing" || status === "buffering") e.pause();
    else void play();
  }, [status, play]);

  const seek = useCallback(
    (t: number) => {
      const e = engineRef.current;
      if (!e) return;
      const target = clampTime(t, e.duration());
      e.seek(target);
      seekHold.current = { until: Date.now() + 1500, target };
      setTime(target);
    },
    []
  );

  const skip = useCallback(
    (delta: number) => {
      // Rapid taps build on the pending target, not the engine's not-yet-updated time.
      const hold = seekHold.current;
      const base = hold && Date.now() < hold.until ? hold.target : (engineRef.current?.time() ?? 0);
      seek(base + delta);
    },
    [seek]
  );

  const changeRate = useCallback((r: number) => {
    setRateState(r);
    engineRef.current?.setRate(r);
  }, []);

  const toggleMute = useCallback(() => {
    const e = engineRef.current;
    if (!e) return;
    const next = !e.muted();
    e.setMuted(next);
    if (!next && e.volume() === 0) e.setVolume(50);
    setMutedState(next);
  }, []);

  const changeVolume = useCallback((v: number) => {
    const e = engineRef.current;
    if (!e) return;
    const vol = Math.max(0, Math.min(100, Math.round(v)));
    e.setVolume(vol);
    e.setMuted(vol === 0);
    setVolumeState(vol);
    setMutedState(vol === 0);
  }, []);

  const toggleCaptions = useCallback(() => {
    const e = engineRef.current;
    if (!e || !e.hasCaptions()) return;
    const next = !e.captionsShowing();
    e.setCaptions(next);
    setCaptionsOn(next);
  }, []);

  const exitFullscreen = useCallback(async () => {
    const o = screen.orientation as OrientationWithLock | undefined;
    if (orientationLocked.current) {
      try {
        o?.unlock?.();
      } catch {}
      orientationLocked.current = false;
    }
    setRotated(false);
    setPseudoFs(false);
    if (fullscreenElement()) {
      const d = document as FsDoc;
      try {
        await (d.exitFullscreen ? d.exitFullscreen() : d.webkitExitFullscreen?.());
      } catch {}
    }
    setFullscreen(false);
  }, []);

  const enterFullscreen = useCallback(async (): Promise<boolean> => {
    const el = rootRef.current as FsEl | null;
    if (!el) return false;
    if (canElementFullscreen(el)) {
      try {
        await (el.requestFullscreen ? el.requestFullscreen({ navigationUI: "hide" }) : el.webkitRequestFullscreen?.());
        setFullscreen(true);
        return true;
      } catch {}
    }
    // iPhone Safari has no element fullscreen: fill the viewport instead.
    setPseudoFs(true);
    setFullscreen(true);
    return false;
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (fullscreen) void exitFullscreen();
    else void enterFullscreen();
  }, [fullscreen, enterFullscreen, exitFullscreen]);

  const rotate = useCallback(async () => {
    if (fullscreen && (rotated || orientationLocked.current)) {
      await exitFullscreen();
      return;
    }
    const portrait = window.innerHeight > window.innerWidth;
    const real = fullscreen ? Boolean(fullscreenElement()) : await enterFullscreen();
    const o = screen.orientation as OrientationWithLock | undefined;
    if (real && o?.lock) {
      try {
        await o.lock("landscape");
        orientationLocked.current = true;
        return;
      } catch {}
    }
    // No orientation lock (iOS Safari, desktop): turn the player on its side with CSS.
    if (portrait) setRotated(true);
  }, [fullscreen, rotated, enterFullscreen, exitFullscreen]);

  const togglePip = useCallback(async () => {
    const v = engineRef.current?.video() as PipVideo | null | undefined;
    if (!v) return;
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else if (v.requestPictureInPicture) await v.requestPictureInPicture();
      else if (v.webkitSetPresentationMode)
        v.webkitSetPresentationMode(v.webkitPresentationMode === "picture-in-picture" ? "inline" : "picture-in-picture");
    } catch {}
  }, []);

  // Leaving fullscreen with the system gesture or Esc resets our state.
  useEffect(() => {
    const onChange = () => {
      if (!fullscreenElement() && !pseudoFs) {
        setFullscreen(false);
        setRotated(false);
        if (orientationLocked.current) {
          try {
            (screen.orientation as OrientationWithLock | undefined)?.unlock?.();
          } catch {}
          orientationLocked.current = false;
        }
      }
    };
    document.addEventListener("fullscreenchange", onChange);
    document.addEventListener("webkitfullscreenchange", onChange);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      document.removeEventListener("webkitfullscreenchange", onChange);
    };
  }, [pseudoFs]);

  // The phone turned for real while CSS-rotated: drop the CSS rotation.
  useEffect(() => {
    if (!rotated) return;
    const onResize = () => {
      if (window.innerWidth > window.innerHeight) setRotated(false);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [rotated]);

  // Pseudo fullscreen: stop the page behind from scrolling.
  useEffect(() => {
    if (!pseudoFs) return;
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = "hidden";
    return () => {
      html.style.overflow = prev;
    };
  }, [pseudoFs]);

  useImperativeHandle(
    ref,
    () => ({
      currentTime: () => engineRef.current?.time() ?? 0,
      seek,
      togglePlay,
      setRate: (r: number) => changeRate(r),
    }),
    [seek, togglePlay, changeRate]
  );

  // ── Keyboard ─────────────────────────────────────────────────────────────
  const handleKey = useCallback(
    (e: KeyboardEvent | ReactKeyboardEvent, scope: "global" | "inside"): boolean => {
      if (e.metaKey || e.ctrlKey || e.altKey) return false;
      const el = e.target as HTMLElement | null;
      if (el?.closest?.("input, textarea, select, [contenteditable=true], [contenteditable='']")) return false;
      const onControl = Boolean(el?.closest?.("button, a, [role=slider], [role=tab], [role=radio], [role=menuitem]"));
      const k = e.key;
      if ((k === " " || k === "Enter") && onControl) return false;
      switch (k) {
        case " ":
        case "k":
        case "K":
          togglePlay();
          break;
        case "j":
        case "J":
          skip(-SKIP_SECONDS);
          break;
        case "l":
        case "L":
          skip(SKIP_SECONDS);
          break;
        case "ArrowLeft":
          if (onControl && el?.getAttribute("role") === "slider") return false;
          skip(-5);
          break;
        case "ArrowRight":
          if (onControl && el?.getAttribute("role") === "slider") return false;
          skip(5);
          break;
        case "ArrowUp":
        case "ArrowDown":
          // Page-wide arrows keep scrolling the page; only steer volume from inside the player.
          if (scope === "global" || onControl) return false;
          changeVolume((muted ? 0 : volume) + (k === "ArrowUp" ? 5 : -5));
          break;
        case "f":
        case "F":
          toggleFullscreen();
          break;
        case "m":
        case "M":
          toggleMute();
          break;
        case "c":
        case "C":
          toggleCaptions();
          break;
        case ">":
          changeRate(stepSpeed(rate, 1));
          break;
        case "<":
          changeRate(stepSpeed(rate, -1));
          break;
        case "Escape":
          if (menu) setMenu(null);
          else if (pseudoFs || rotated) void exitFullscreen();
          else return false;
          break;
        default:
          if (/^[0-9]$/.test(k) && duration > 0) seek((Number(k) / 10) * duration);
          else return false;
      }
      e.preventDefault();
      poke();
      return true;
    },
    [
      togglePlay,
      skip,
      changeVolume,
      muted,
      volume,
      toggleFullscreen,
      toggleMute,
      toggleCaptions,
      changeRate,
      rate,
      menu,
      pseudoFs,
      rotated,
      exitFullscreen,
      duration,
      seek,
      poke,
    ]
  );

  useEffect(() => {
    if (keyboard !== "global") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (rootRef.current?.contains(e.target as Node)) return; // the player's own handler runs
      handleKey(e, "global");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [keyboard, handleKey]);

  // ── Gestures on the video surface ─────────────────────────────────────────
  const showRipple = (side: "back" | "forward") => {
    setRipple((r) => ({
      side,
      total: r && r.side === side ? r.total + SKIP_SECONDS : SKIP_SECONDS,
      n: (r?.n ?? 0) + 1,
    }));
    if (rippleTimer.current) clearTimeout(rippleTimer.current);
    rippleTimer.current = setTimeout(() => setRipple(null), 700);
  };

  const zoneOf = (e: ReactPointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    // CSS-rotated: the video's horizontal axis runs down the screen.
    return rotated ? tapZone(e.clientY - r.top, r.height) : tapZone(e.clientX - r.left, r.width);
  };

  const onSurfaceUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (status === "error") return;
    if (menu) {
      setMenu(null);
      return;
    }
    const now = Date.now();
    const zone = zoneOf(e);
    if (e.pointerType === "mouse") {
      // Desktop: click plays or pauses, double click toggles fullscreen.
      if (now - lastTap.current.at < DOUBLE_TAP_MS) {
        if (tapTimer.current) clearTimeout(tapTimer.current);
        lastTap.current = { at: 0, zone: "" };
        toggleFullscreen();
        return;
      }
      lastTap.current = { at: now, zone };
      if (tapTimer.current) clearTimeout(tapTimer.current);
      tapTimer.current = setTimeout(() => {
        togglePlay();
        poke();
      }, DOUBLE_TAP_MS);
      return;
    }
    // Touch: a double tap on either side skips; keep tapping to skip further.
    const isDouble = now - lastTap.current.at < DOUBLE_TAP_MS * 2 && lastTap.current.zone === zone;
    if (zone !== "middle" && started && (isDouble || (ripple && ripple.side === zone))) {
      if (tapTimer.current) clearTimeout(tapTimer.current);
      lastTap.current = { at: now, zone };
      skip(zone === "back" ? -SKIP_SECONDS : SKIP_SECONDS);
      showRipple(zone);
      // Like YouTube: the controls step aside so the skip feedback reads on its own.
      if (playing) setVisible(false);
      return;
    }
    lastTap.current = { at: now, zone };
    if (tapTimer.current) clearTimeout(tapTimer.current);
    const single = () => {
      if (!started && !playing) {
        void play();
        return;
      }
      if (shown && playing) setVisible(false);
      else poke();
    };
    if (zone === "middle" || !started) single();
    else tapTimer.current = setTimeout(single, DOUBLE_TAP_MS);
  };

  // ── Seek bar ──────────────────────────────────────────────────────────────
  const scrubTo = (e: ReactPointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const f = rotated ? fractionAt(e.clientY, r.top, r.height) : fractionAt(e.clientX, r.left, r.width);
    return f * duration;
  };
  const onTrackDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!duration) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setScrub(scrubTo(e));
  };
  const onTrackMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (scrub === null) return;
    setScrub(scrubTo(e));
  };
  const onTrackUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (scrub === null) return;
    seek(scrubTo(e));
    setScrub(null);
    poke();
  };
  const onTrackKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5, PageDown: -60, PageUp: 60 }[e.key];
    if (step !== undefined) seek(time + step);
    else if (e.key === "Home") seek(0);
    else if (e.key === "End") seek(duration);
    else return;
    e.preventDefault();
    e.stopPropagation();
    poke();
  };

  const shownTime = scrub ?? time;
  const pct = duration > 0 ? (shownTime / duration) * 100 : 0;
  const posterId =
    source.kind === "youtube" ? (source.videoId ?? (mediaId && mediaId !== source.playlistId ? mediaId : undefined)) : undefined;
  const poster = source.kind === "file" ? source.poster : posterId ? `https://i.ytimg.com/vi/${posterId}/hqdefault.jpg` : undefined;
  const showPoster = !started && !frameTap && status !== "error" && Boolean(poster);
  const VolumeIcon = muted || volume === 0 ? VolumeX : volume < 50 ? Volume1 : Volume2;
  const isFs = fullscreen || pseudoFs;

  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: the player is a keyboard target for its shortcuts
    <div
      ref={rootRef}
      role="region"
      aria-label={`Video: ${title}`}
      aria-roledescription="video player"
      tabIndex={0}
      onKeyDown={(e) => handleKey(e, "inside")}
      onFocusCapture={poke}
      onPointerMove={(e) => {
        if (e.pointerType === "mouse") poke();
      }}
      onMouseLeave={() => playing && setVisible(false)}
      className={cn(
        "group/player relative isolate select-none overflow-hidden bg-black text-white outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        pseudoFs ? "fixed inset-0 z-[var(--z-modal)] h-dvh w-screen" : "aspect-video w-full",
        !shown && "cursor-none",
        className
      )}
    >
      <div
        className={cn(
          "absolute inset-0",
          rotated && "fixed left-[100vw] top-0 h-[100vw] w-[100dvh] origin-top-left rotate-90"
        )}
      >
        {/* Media */}
        {source.kind === "youtube" ? (
          <div
            ref={hostRef}
            // A size container, so the engine can fit the frame with cq units (see fitFrame).
            style={{ containerType: "size" }}
            className={cn("absolute inset-0", frameTap ? "z-20" : "pointer-events-none")}
          />
        ) : (
          <video
            key={reload}
            ref={videoRef}
            src={source.src}
            poster={source.poster}
            playsInline
            preload="metadata"
            className="absolute inset-0 h-full w-full"
            aria-hidden
          >
            {source.tracks?.map((t) => (
              <track key={t.src} kind="captions" src={t.src} srcLang={t.srclang} label={t.label} />
            ))}
          </video>
        )}

        {showPoster && (
          <img src={poster} alt="" className="pointer-events-none absolute inset-0 h-full w-full object-cover" />
        )}

        {/* Gesture surface: taps, double taps, clicks */}
        <div
          className="absolute inset-0 z-10 touch-manipulation"
          onPointerUp={onSurfaceUp}
          aria-hidden
        />

        {/* Double-tap feedback */}
        {ripple && (
          <div
            key={ripple.n}
            aria-hidden
            className={cn(
              "pointer-events-none absolute inset-y-0 z-20 flex w-2/5 items-center justify-center overflow-hidden bg-white/10 animate-in fade-in duration-150",
              ripple.side === "back" ? "left-0 rounded-r-full" : "right-0 rounded-l-full"
            )}
          >
            <span className="flex flex-col items-center gap-1 text-sm font-semibold">
              {ripple.side === "back" ? <RotateCcw className="size-6" /> : <RotateCw className="size-6" />}
              {ripple.side === "back" ? "−" : "+"}
              {ripple.total} s
            </span>
          </div>
        )}

        {/* Loading */}
        {(status === "loading" || (status === "buffering" && started)) && !error && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center" aria-hidden>
            <Loader2 className="size-10 animate-spin text-white" />
          </div>
        )}

        {/* iOS: hand the first tap to YouTube */}
        {frameTap && (
          <p className="pointer-events-none absolute inset-x-0 top-3 z-30 mx-auto w-fit rounded-full bg-black/70 px-3 py-1.5 text-xs font-semibold">
            Tap the video to start
          </p>
        )}

        {/* Error */}
        {error && (
          <div
            role="alert"
            className="absolute inset-0 z-40 flex flex-col items-center justify-center gap-3 bg-black/85 p-4 text-center"
          >
            <CircleAlert className="size-7 text-white" aria-hidden />
            <p className="max-w-xs text-sm font-semibold">{error.message}</p>
            <div className="flex flex-wrap justify-center gap-2">
              {error.external ? (
                <a
                  href={error.external}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 items-center gap-2 rounded-full bg-brand px-5 text-sm font-semibold text-brand-fg transition-ui hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  Watch on YouTube <ExternalLink className="size-4" aria-hidden />
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => setReload((n) => n + 1)}
                  className="inline-flex h-11 items-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-black transition-ui hover:bg-white/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                  <RefreshCw className="size-4" aria-hidden /> Try again
                </button>
              )}
            </div>
          </div>
        )}

        {/* Controls */}
        {!error && !frameTap && (
          <div
            className={cn(
              "pointer-events-none absolute inset-0 z-30 flex flex-col justify-between transition-opacity duration-200",
              shown ? "opacity-100" : "opacity-0"
            )}
            data-visible={shown || undefined}
          >
            {/* Top: captions, speed, quality, picture in picture */}
            <div className="relative z-10 flex items-start justify-between gap-2 bg-gradient-to-b from-black/60 to-transparent p-1 pb-3 sm:p-2 sm:pb-8">
              {isFs ? (
                <p className="min-w-0 truncate px-2 pt-2.5 text-sm font-semibold">{title}</p>
              ) : (
                <span />
              )}
              <div className={cn("flex shrink-0 items-center", shown && "pointer-events-auto")}>
                {captionsAvailable && (
                  <CtrlButton
                    label={captionsOn ? "Turn captions off" : "Turn captions on"}
                    pressed={captionsOn}
                    onClick={toggleCaptions}
                  >
                    {captionsOn ? <Captions /> : <CaptionsOff />}
                  </CtrlButton>
                )}
                <CtrlButton
                  label={`Playback speed, ${formatSpeed(rate)}`}
                  expanded={menu === "speed"}
                  onClick={() => setMenu((m) => (m === "speed" ? null : "speed"))}
                  className="w-auto min-w-11 px-2 text-sm font-semibold tabular-nums"
                >
                  {formatSpeed(rate)}
                </CtrlButton>
                {qualities.length > 1 && (
                  <CtrlButton
                    label={`Quality, ${QUALITY_LABELS[quality] ?? quality}`}
                    expanded={menu === "quality"}
                    onClick={() => setMenu((m) => (m === "quality" ? null : "quality"))}
                  >
                    <Settings2 />
                  </CtrlButton>
                )}
                {pipSupported && (
                  <CtrlButton label="Picture in picture" onClick={togglePip} className="max-sm:hidden">
                    <PictureInPicture2 />
                  </CtrlButton>
                )}
                {isFs && (
                  <CtrlButton label="Close fullscreen" onClick={() => void exitFullscreen()}>
                    <X />
                  </CtrlButton>
                )}
              </div>
            </div>

            {/* Middle: skip back, play/pause, skip forward */}
            <div
              // Out of the column flow, so a 200px-tall phone player still fits all three rows.
              className={cn(
                "absolute inset-0 flex items-center justify-center gap-6 sm:gap-10",
                shown && "[&>button]:pointer-events-auto"
              )}
            >
              <CtrlButton
                label={`Back ${SKIP_SECONDS} seconds`}
                onClick={() => skip(-SKIP_SECONDS)}
                className={cn("size-11 bg-black/40 sm:size-12", !started && "invisible", !coarse && "sm:hidden")}
              >
                <RotateCcw />
              </CtrlButton>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  togglePlay();
                  poke();
                }}
                aria-label={playing ? "Pause" : "Play"}
                className="flex size-14 items-center justify-center rounded-full bg-black/55 text-white transition-ui hover:bg-black/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:size-16 [&_svg]:size-7"
              >
                {playing ? <Pause className="fill-current" /> : <Play className="ml-1 fill-current" />}
              </button>
              <CtrlButton
                label={`Forward ${SKIP_SECONDS} seconds`}
                onClick={() => skip(SKIP_SECONDS)}
                className={cn("size-11 bg-black/40 sm:size-12", !started && "invisible", !coarse && "sm:hidden")}
              >
                <RotateCw />
              </CtrlButton>
            </div>

            {/* Bottom: seek bar, time, volume, rotate, fullscreen */}
            <div className="relative z-10 bg-gradient-to-t from-black/70 to-transparent px-1 pt-3 sm:px-2 sm:pt-8">
              <div
                ref={trackRef}
                role="slider"
                tabIndex={shown ? 0 : -1}
                aria-label="Seek"
                aria-valuemin={0}
                aria-valuemax={Math.max(0, Math.floor(duration))}
                aria-valuenow={Math.floor(shownTime)}
                aria-valuetext={`${spokenTime(shownTime)} of ${spokenTime(duration)}`}
                onPointerDown={onTrackDown}
                onPointerMove={onTrackMove}
                onPointerUp={onTrackUp}
                onPointerCancel={() => setScrub(null)}
                onKeyDown={onTrackKey}
                className={cn(
                  "group/track relative mx-2 flex h-6 cursor-pointer touch-none items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white",
                  shown && "pointer-events-auto"
                )}
              >
                <div className="relative h-1 w-full overflow-hidden rounded-full bg-white/25 transition-[height] duration-150 group-hover/track:h-1.5">
                  <div
                    className="absolute inset-y-0 left-0 bg-white/45"
                    style={{ width: `${Math.min(100, buffered * 100)}%` }}
                  />
                  <div className="absolute inset-y-0 left-0 bg-brand" style={{ width: `${pct}%` }} />
                </div>
                <div
                  className={cn(
                    "absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand shadow-sm transition-transform",
                    scrub !== null ? "scale-125" : "group-hover/track:scale-110"
                  )}
                  style={{ left: `${pct}%` }}
                  aria-hidden
                />
                {scrub !== null && (
                  <span
                    className="absolute -top-8 -translate-x-1/2 rounded-sm bg-black/80 px-2 py-0.5 text-xs font-semibold tabular-nums"
                    style={{ left: `clamp(1.5rem, ${pct}%, calc(100% - 1.5rem))` }}
                    aria-hidden
                  >
                    {formatTime(scrub)}
                  </span>
                )}
              </div>

              <div className={cn("flex items-center", shown && "[&>button]:pointer-events-auto [&>input]:pointer-events-auto")}>
                <CtrlButton label={playing ? "Pause" : "Play"} onClick={togglePlay} className="max-sm:hidden">
                  {playing ? <Pause className="fill-current" /> : <Play className="fill-current" />}
                </CtrlButton>
                <CtrlButton label={muted ? "Unmute" : "Mute"} pressed={muted} onClick={toggleMute}>
                  <VolumeIcon />
                </CtrlButton>
                {!coarse && (
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={muted ? 0 : volume}
                    onChange={(e) => changeVolume(Number(e.target.value))}
                    onKeyDown={(e) => e.stopPropagation()}
                    aria-label="Volume"
                    aria-valuetext={`${muted ? 0 : volume}%`}
                    className="mr-2 h-11 w-20 cursor-pointer accent-brand max-sm:hidden"
                  />
                )}
                <p className="px-1.5 text-xs font-semibold tabular-nums sm:text-sm">
                  <span>{formatTime(shownTime)}</span>
                  <span className="text-white/70"> / {formatTime(duration)}</span>
                </p>
                <span className="flex-1" />
                {coarse && (
                  <CtrlButton
                    label={rotated || (isFs && orientationLocked.current) ? "Exit landscape" : "Rotate to landscape"}
                    onClick={() => void rotate()}
                  >
                    <RotateCwSquare />
                  </CtrlButton>
                )}
                <CtrlButton label={isFs ? "Exit fullscreen" : "Fullscreen"} onClick={toggleFullscreen}>
                  {isFs ? <Minimize /> : <Maximize />}
                </CtrlButton>
              </div>
            </div>
          </div>
        )}

        {/* Speed / quality sheet */}
        {menu && !error && (
          <div
            role="dialog"
            aria-label={menu === "speed" ? "Playback speed" : "Quality"}
            className="absolute inset-x-0 bottom-0 z-40 max-h-full overflow-y-auto rounded-t-lg bg-black/90 p-3 sm:inset-x-auto sm:bottom-14 sm:right-2 sm:w-72 sm:rounded-lg"
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.stopPropagation();
                setMenu(null);
              }
            }}
          >
            <div className="mb-2 flex items-center justify-between">
              <p className="pl-1 text-sm font-semibold">{menu === "speed" ? "Playback speed" : "Quality"}</p>
              <CtrlButton label="Close" onClick={() => setMenu(null)} className="size-9">
                <X />
              </CtrlButton>
            </div>
            <div
              role="radiogroup"
              aria-label={menu === "speed" ? "Playback speed" : "Quality"}
              className="grid grid-cols-4 gap-1.5"
            >
              {(menu === "speed" ? SPEEDS.map(String) : ["auto", ...qualities]).map((v) => {
                const checked = menu === "speed" ? Number(v) === rate : v === quality;
                return (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={checked}
                    autoFocus={checked}
                    onClick={() => {
                      if (menu === "speed") changeRate(Number(v));
                      else {
                        engineRef.current?.setQuality(v);
                        setQualityState(v);
                      }
                      setMenu(null);
                      poke();
                    }}
                    className={cn(
                      "flex h-11 items-center justify-center rounded-md text-sm font-semibold tabular-nums transition-ui focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white",
                      checked ? "bg-brand text-brand-fg" : "bg-white/10 text-white hover:bg-white/20"
                    )}
                  >
                    {menu === "speed" ? (Number(v) === 1 ? "Normal" : formatSpeed(Number(v))) : (QUALITY_LABELS[v] ?? v)}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {children && <div className="absolute inset-0 z-50 [&:empty]:hidden">{children}</div>}
      </div>
    </div>
  );
});

function resumeIdFor(e: Engine, fallback: string): string {
  const m = e.mediaId();
  // Inside a YouTube playlist the playing video changes; remember each one on its own.
  return m && fallback.startsWith("yt:") ? `yt:${m}` : fallback;
}

function CtrlButton({
  label,
  onClick,
  pressed,
  expanded,
  className,
  children,
}: {
  label: string;
  onClick: () => void;
  pressed?: boolean;
  expanded?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      aria-expanded={expanded}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={cn(
        "flex size-11 shrink-0 items-center justify-center rounded-full text-white transition-ui hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white [&_svg]:size-5",
        className
      )}
    >
      {children}
    </button>
  );
}
