/**
 * CampusLoop Haptic Feedback Engine
 *
 * Short vibration patterns on devices that support `navigator.vibrate`
 * (Android browsers and the Android apps; iOS Safari ignores it).
 * - Honours the "campusloop_haptics" setting.
 * - Skips calls before the first user gesture (Chrome blocks them and logs a
 *   console warning) and while the tab is hidden.
 * - Throttles rapid repeats so a burst of taps never becomes one long buzz.
 * - Never throws.
 *
 * Use haptics for meaningful moments (like, send, success, error, destructive
 * confirm). Ordinary buttons and links do not vibrate.
 */

const STORAGE_KEY = "campusloop_haptics";
const MIN_GAP_MS = 60;

class HapticsEngine {
  private enabled = true;
  private last = 0;

  constructor() {
    if (typeof window === "undefined") return;
    try {
      this.enabled = window.localStorage.getItem(STORAGE_KEY) !== "false";
    } catch {
      this.enabled = true;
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
  }

  private vibrate(pattern: number | number[]) {
    try {
      if (!this.enabled || typeof window === "undefined") return;
      if (typeof navigator.vibrate !== "function") return;
      if (document.visibilityState === "hidden") return;
      const ua = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } })
        .userActivation;
      if (ua && !ua.hasBeenActive) return;
      const now = performance.now();
      if (now - this.last < MIN_GAP_MS) return;
      this.last = now;
      navigator.vibrate(pattern);
    } catch {
      /* haptics are decoration; never break the UI */
    }
  }

  /** Ultra-light tick (selection changes, drag thresholds). */
  public light() {
    this.vibrate(8);
  }

  /** Standard pulse (like toggle, follow). */
  public medium() {
    this.vibrate(18);
  }

  /** Heartbeat rhythm (double-tap heart). */
  public heartbeat() {
    this.vibrate([12, 60, 16]);
  }

  /** Signature pulse for reposts. */
  public repost() {
    this.vibrate([14, 40, 22]);
  }

  /** Success pulse (message sent, link copied). */
  public success() {
    this.vibrate([16, 50, 16]);
  }

  /** Celebratory burst (matches and crush unlocks). */
  public match() {
    this.vibrate([30, 60, 30, 80, 40]);
  }

  /** Heavy pulse (destructive confirm). */
  public heavy() {
    this.vibrate(40);
  }

  /**
   * Double buzz for rejected actions (validation failures, failed submits).
   * Distinct from `heavy()` so a refusal never feels like a confirmation.
   */
  public error() {
    this.vibrate([45, 60, 45]);
  }
}

export const haptics = new HapticsEngine();
