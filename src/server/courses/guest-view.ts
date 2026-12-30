import type { CourseLecture } from "@/server/db/schema";

type Lockable = Pick<CourseLecture, "isPreview" | "videoRef" | "body" | "attachments">;

/** The lecture as a visitor without an account may get it: title and length always, the material only when it is free. */
function lock<L extends Lockable>(lecture: L): L {
  return lecture.isPreview ? lecture : { ...lecture, videoRef: null, body: null, attachments: [] };
}

/** Takes the videos, text and files of the lectures that need an account out of what is sent to a guest. */
export function guestView<L extends Lockable, S extends { lectures: L[] }, D extends { lectures: L[]; sections: S[] }>(
  detail: D
): D {
  return {
    ...detail,
    lectures: detail.lectures.map(lock),
    sections: detail.sections.map((section) => ({ ...section, lectures: section.lectures.map(lock) })),
  };
}
