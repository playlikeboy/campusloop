/**
 * Which files members may upload, and the type each one is stored and served with. The type
 * that comes with an upload is only a claim: with some types a browser runs what is inside.
 */
const TYPES: Readonly<Record<string, readonly [string, ...string[]]>> = {
  jpg: ["image/jpeg"],
  jpeg: ["image/jpeg"],
  png: ["image/png"],
  webp: ["image/webp"],
  gif: ["image/gif"],
  avif: ["image/avif"],
  heic: ["image/heic"],
  // The same ending can hold a film or a voice note. The claim decides between the two.
  mp4: ["video/mp4", "audio/mp4"],
  webm: ["video/webm", "audio/webm"],
  mov: ["video/quicktime"],
  m4v: ["video/mp4"],
  mp3: ["audio/mpeg"],
  wav: ["audio/wav"],
  ogg: ["audio/ogg", "video/ogg"],
  m4a: ["audio/mp4"],
  aac: ["audio/aac"],
  pdf: ["application/pdf"],
  doc: ["application/msword"],
  docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  ppt: ["application/vnd.ms-powerpoint"],
  pptx: ["application/vnd.openxmlformats-officedocument.presentationml.presentation"],
  xls: ["application/vnd.ms-excel"],
  xlsx: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  txt: ["text/plain"],
  csv: ["text/csv"],
  zip: ["application/zip"],
  epub: ["application/epub+zip"],
};

/** "image/png; charset=x" is "image/png". */
const withoutDetails = (type: string): string => type.split(";", 1)[0].trim().toLowerCase();

/** The type to store a file with, by the ending of its name. Null when such files are not accepted. */
export function storedType(extension: string, claimed: string): string | null {
  if (!Object.hasOwn(TYPES, extension)) return null;
  const types = TYPES[extension];
  const claim = withoutDetails(claimed);
  return types.includes(claim) ? claim : types[0];
}

const SHOWN = /^(?:image\/(?:png|jpe?g|webp|gif|avif|heic|heif)|(?:video|audio)\/[\w.+-]+|application\/pdf)$/;

/**
 * True for pictures, films, sound and PDFs: nothing in them can act in the name of the site.
 * Everything else is offered as a download, also a file from a time when any type was stored.
 */
export const isShownInBrowser = (type: string): boolean => SHOWN.test(withoutDetails(type));
