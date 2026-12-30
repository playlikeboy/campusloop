/**
 * CampusLoop Web Audio Sound Engine
 *
 * Synthesizes short, soft UI sounds with the Web Audio API. No audio files,
 * no network. Design rules:
 * - One AudioContext, created lazily on the first user gesture (browsers block
 *   audio before that) and resumed whenever it gets suspended.
 * - Every voice uses an attack/release envelope so nothing clicks or pops.
 * - Each sound is throttled so rapid repeats do not stack into noise.
 * - Low master volume, silent while the tab is hidden, honours the
 *   "campusloop_sounds" setting, and never throws.
 *
 * Use sounds for meaningful moments only (send, like, match, success, error).
 * Ordinary buttons and links stay silent; `tap()` is kept for older callers and
 * plays a barely audible tick.
 */

const STORAGE_KEY = "campusloop_sounds";
const MASTER_VOLUME = 0.55;

type Wave = OscillatorType;

interface ToneOptions {
  /** Start frequency in Hz. */
  freq: number;
  /** Optional end frequency for a pitch glide. */
  to?: number;
  /** Seconds from now. */
  at?: number;
  /** Total length in seconds, including release. */
  dur: number;
  /** Peak gain before the master bus (0..1). */
  gain: number;
  type?: Wave;
  /** Attack time in seconds. */
  attack?: number;
}

function readEnabled(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== "false";
  } catch {
    return true;
  }
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private enabled = true;
  private unlocked = false;
  private lastPlayed = new Map<string, number>();

  constructor() {
    if (typeof window === "undefined") return;
    this.enabled = readEnabled();
    this.listenForGesture();
  }

  /** Create or resume the context on the first real user gesture. */
  private listenForGesture() {
    const unlock = () => {
      this.unlocked = true;
      if (!this.enabled) return;
      const ctx = this.ensureContext();
      if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {});
    };
    const opts: AddEventListenerOptions = { capture: true, passive: true };
    for (const type of ["pointerdown", "keydown", "touchend"]) {
      window.addEventListener(type, unlock, opts);
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx({ latencyHint: "interactive" });
      const master = ctx.createGain();
      master.gain.value = MASTER_VOLUME;
      master.connect(ctx.destination);
      this.ctx = ctx;
      this.master = master;
      return ctx;
    } catch {
      return null;
    }
  }

  private hasUserActivation(): boolean {
    if (this.unlocked) return true;
    const ua = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } })
      .userActivation;
    return ua?.hasBeenActive ?? false;
  }

  /**
   * Shared gate: enabled, visible tab, user has interacted, not throttled.
   * Returns a ready context or null.
   */
  private ready(name: string, minGapMs: number): AudioContext | null {
    if (!this.enabled || typeof window === "undefined") return null;
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return null;
    if (!this.hasUserActivation()) return null;

    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    const last = this.lastPlayed.get(name) ?? -Infinity;
    if (now - last < minGapMs) return null;
    this.lastPlayed.set(name, now);

    const ctx = this.ensureContext();
    if (!ctx || !this.master) return null;
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    if (ctx.state === "closed") return null;
    return ctx;
  }

  /** One enveloped oscillator voice routed through the master bus. */
  private tone(ctx: AudioContext, o: ToneOptions) {
    if (!this.master) return;
    const start = ctx.currentTime + 0.005 + (o.at ?? 0);
    const attack = Math.min(o.attack ?? 0.006, o.dur / 3);
    const end = start + o.dur;

    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = o.type ?? "sine";
    osc.frequency.setValueAtTime(o.freq, start);
    if (o.to && o.to !== o.freq) {
      osc.frequency.exponentialRampToValueAtTime(o.to, start + o.dur * 0.8);
    }

    env.gain.setValueAtTime(0, start);
    env.gain.linearRampToValueAtTime(o.gain, start + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, end);

    osc.connect(env);
    env.connect(this.master);
    osc.start(start);
    osc.stop(end + 0.02);
    osc.onended = () => {
      try {
        osc.disconnect();
        env.disconnect();
      } catch {
        /* already disconnected */
      }
    };
  }

  private play(name: string, minGapMs: number, voices: ToneOptions[]) {
    try {
      const ctx = this.ready(name, minGapMs);
      if (!ctx) return;
      for (const v of voices) this.tone(ctx, v);
    } catch {
      /* sound is decoration; never break the UI */
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(value: boolean) {
    this.enabled = value;
    try {
      window.localStorage.setItem(STORAGE_KEY, value ? "true" : "false");
    } catch {
      /* storage blocked */
    }
    if (!value && this.ctx && this.ctx.state === "running") {
      this.ctx.suspend().catch(() => {});
    }
  }

  /** Barely audible tick. Kept for older callers; do not add new uses. */
  public tap() {
    this.play("tap", 90, [{ freq: 1900, to: 1400, dur: 0.022, gain: 0.05, attack: 0.002 }]);
  }

  /** Soft bubble for likes, upvotes and toggles that add something. */
  public pop() {
    this.play("pop", 70, [
      { freq: 520, to: 860, dur: 0.09, gain: 0.16, attack: 0.004 },
      { freq: 1040, to: 1720, dur: 0.06, gain: 0.03, attack: 0.004 },
    ]);
  }

  /** Light upward swoosh for sending a message, comment or post. */
  public send() {
    this.play("send", 120, [
      { freq: 440, to: 880, dur: 0.14, gain: 0.12, attack: 0.01 },
      { freq: 880, to: 1320, dur: 0.1, gain: 0.03, at: 0.02, attack: 0.01 },
    ]);
  }

  /** Small glassy chime for reposts, saves and copies. */
  public ting() {
    this.play("ting", 150, [
      { freq: 1318.5, dur: 0.32, gain: 0.1, attack: 0.004 },
      { freq: 1975.5, dur: 0.24, gain: 0.035, attack: 0.004 },
    ]);
  }

  /** Short rising arpeggio for matches and crush unlocks. */
  public match() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    this.play(
      "match",
      600,
      notes.map((freq, i) => ({ freq, at: i * 0.065, dur: 0.3, gain: 0.09, attack: 0.008 })),
    );
  }

  /** Soft downward latch for archive and remove-to-collection actions. */
  public archive() {
    this.play("archive", 120, [{ freq: 700, to: 420, dur: 0.11, gain: 0.11, attack: 0.004 }]);
  }

  /** Attention bell for incoming orders and calls. */
  public ring() {
    const notes = [880, 1174.66, 1760];
    this.play(
      "ring",
      800,
      notes.map((freq, i) => ({ freq, at: i * 0.09, dur: 0.38, gain: 0.1, attack: 0.006 })),
    );
  }

  /** Two-note rise for completed actions (saved, booked, published). */
  public success() {
    this.play("success", 300, [
      { freq: 659.25, dur: 0.16, gain: 0.1, attack: 0.006 },
      { freq: 987.77, at: 0.08, dur: 0.24, gain: 0.1, attack: 0.006 },
    ]);
  }

  /** Low two-step dip for failures. */
  public error() {
    this.play("error", 400, [
      { freq: 330, dur: 0.1, gain: 0.11, type: "triangle", attack: 0.006 },
      { freq: 247, at: 0.1, dur: 0.16, gain: 0.11, type: "triangle", attack: 0.006 },
    ]);
  }
}

export const sounds = new SoundEngine();
