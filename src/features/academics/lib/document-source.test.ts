import { describe, expect, it } from "vitest";
import { describeDocument, downloadName, downloadUrl } from "./document-source";

const R2 = "https://campusloop.space/api/files/r2/academic/os.pdf";

describe("describeDocument", () => {
  it("shows a YouTube link as a video and keeps the playlist", () => {
    const source = describeDocument("https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL123");
    expect(source).toMatchObject({ kind: "video", videoId: "dQw4w9WgXcQ", playlistId: "PL123" });
  });

  it("embeds a Drive folder in the chosen layout and opens the clean folder address", () => {
    const source = describeDocument("https://drive.google.com/drive/u/0/folders/1AbC?usp=sharing", {
      folderLayout: "list",
    });
    expect(source.kind).toBe("folder");
    expect(source.embedUrl).toBe("https://drive.google.com/embeddedfolderview?id=1AbC#list");
    expect(source.openUrl).toBe("https://drive.google.com/drive/folders/1AbC");
  });

  it("does not frame a placeholder folder", () => {
    expect(describeDocument("https://drive.google.com/drive/folders/campusloop-dsa").embedUrl).toBeNull();
  });

  it("uses the preview address for a Drive file", () => {
    const source = describeDocument("https://drive.google.com/file/d/9Xy/view?usp=sharing");
    expect(source).toMatchObject({ kind: "document", embedUrl: "https://drive.google.com/file/d/9Xy/preview" });
  });

  it("opens our own PDFs in the browser viewer, whatever engine is picked", () => {
    const source = describeDocument(R2, { engine: "google" });
    expect(source.embedUrl).toMatch(/^https:\/\/campusloop\.space\/.*#toolbar=1/);
    expect(source.canSwitchEngine).toBe(false);
  });

  it("sends other PDFs through Google's viewer until the reader switches", () => {
    const url = "https://example.edu/notes.pdf";
    expect(describeDocument(url).embedUrl).toContain("docs.google.com/viewer");
    expect(describeDocument(url, { engine: "native" }).embedUrl).toContain("example.edu/notes.pdf#toolbar=1");
    expect(describeDocument(url).canSwitchEngine).toBe(true);
  });

  it("never frames a raw GitHub PDF directly, because it would download itself", () => {
    const url = "https://raw.githubusercontent.com/a/b/notes.pdf";
    expect(describeDocument(url, { engine: "native" }).embedUrl).toContain("docs.google.com/viewer");
  });

  it("frames websites and uploaded pages as they are", () => {
    expect(describeDocument("https://sites.google.com/view/course").kind).toBe("site");
    expect(describeDocument("https://example.edu/course/").kind).toBe("site");
    expect(describeDocument("https://campusloop.space/api/files/r2/academic-html/x").kind).toBe("page");
    expect(describeDocument("https://example.edu/x", { type: "HTML" }).kind).toBe("page");
  });

  it("spots circuit files and missing links", () => {
    expect(describeDocument("https://example.edu/amp.ms14").kind).toBe("circuit");
    expect(describeDocument(null).kind).toBe("empty");
  });
});

describe("downloads", () => {
  it("turns a Drive file into a download and leaves folders to Drive", () => {
    expect(downloadUrl("https://drive.google.com/file/d/9Xy/view")).toBe(
      "https://drive.google.com/uc?export=download&id=9Xy"
    );
    expect(downloadUrl("https://drive.google.com/drive/folders/1AbC?usp=x")).toBe(
      "https://drive.google.com/drive/folders/1AbC"
    );
    expect(downloadUrl(R2)).toBe(R2);
  });

  it("keeps the real file extension", () => {
    expect(downloadName("https://x.edu/a/slides.pptx?v=2", "CS301", "OS notes")).toBe("CS301_OS_notes.pptx");
    expect(downloadName("https://drive.google.com/file/d/9Xy/view", "CS301", "OS")).toBe("CS301_OS.pdf");
  });
});
