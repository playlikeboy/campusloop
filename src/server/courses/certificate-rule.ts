import { formatDuration, playableSource } from "@/lib/courses/format";

/**
 * When a course certificate may be issued. Ticking every lecture is not enough:
 * a certificate says someone watched the course, so the player must have seen
 * it. Two checks on top of "every lecture is done":
 * - most lectures that play here were watched past the middle;
 * - enough real time has passed since enrolling to have watched them.
 * The limits are loose on purpose, so fast playback, a few skipped lectures and
 * a phone that lost its connection never block an honest learner.
 */
export const CERTIFICATE_RULE = {
  /** A lecture counts as watched from this share of its length. */
  watchedShare: 0.6,
  /** Share of the playable lectures that must count as watched. */
  lecturesShare: 0.7,
  /** Least real time since enrolling, as a share of the course length (2x speed with skips still passes). */
  timeShare: 0.25,
} as const;

export interface RuleLecture {
  id: string;
  kind: string;
  videoProvider: string | null;
  videoRef: string | null;
  durationSec: number;
}

export interface CertificateInput {
  lectures: RuleLecture[];
  completedIds: string[];
  /** Furthest saved second per lecture id. */
  positions: Record<string, number>;
  enrolledAt: Date;
  now: Date;
}

export type CertificateCheck = { ready: true } | { ready: false; reason: "lectures" | "watched" | "time"; message: string };

/** Embeds from other sites and links do not report a position, so those only need the tick. */
function reportsPosition(lecture: RuleLecture): boolean {
  return lecture.kind === "VIDEO" && lecture.durationSec > 0 && playableSource(lecture.videoProvider, lecture.videoRef) !== null;
}

/** What this course asks for, in numbers. The course page tells students the same numbers before they start. */
export function certificateNeeds(lectures: RuleLecture[]) {
  const playable = lectures.filter(reportsPosition);
  const lengthSec = lectures.reduce((sum, l) => sum + l.durationSec, 0);
  return {
    playable,
    /** How many of the playable lectures must be watched past `watchedShare`. */
    watched: Math.ceil(playable.length * CERTIFICATE_RULE.lecturesShare),
    lengthSec,
    /** Least seconds between joining and the certificate. */
    waitSec: Math.ceil(lengthSec * CERTIFICATE_RULE.timeShare),
  };
}

export function checkCertificate({ lectures, completedIds, positions, enrolledAt, now }: CertificateInput): CertificateCheck {
  const completed = new Set(completedIds);
  const done = lectures.filter((l) => completed.has(l.id)).length;
  if (lectures.length === 0 || done < lectures.length) {
    return { ready: false, reason: "lectures", message: `Finish every lecture first (${done} of ${lectures.length} done).` };
  }

  const { playable, watched: needed, lengthSec, waitSec: leastSec } = certificateNeeds(lectures);
  const watched = playable.filter((l) => (positions[l.id] ?? 0) >= l.durationSec * CERTIFICATE_RULE.watchedShare).length;
  if (watched < needed) {
    return {
      ready: false,
      reason: "watched",
      message: `The certificate is for watching the course. You've watched ${watched} of ${playable.length} lectures here so far, and it needs ${needed}.`,
    };
  }

  const passedSec = Math.max(0, (now.getTime() - enrolledAt.getTime()) / 1000);
  const waitSec = Math.ceil(leastSec - passedSec);
  if (waitSec > 0) {
    return {
      ready: false,
      reason: "time",
      message: `This course is ${formatDuration(lengthSec)} of video, and you started it very recently. You can get the certificate in ${formatDuration(Math.max(60, waitSec))}.`,
    };
  }
  return { ready: true };
}
