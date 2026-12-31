import { describe, expect, it } from "vitest";
import { isShownInBrowser, storedType } from "./file-types";

describe("storedType", () => {
  it("goes by the ending of the name, whatever type the upload claims", () => {
    expect(storedType("txt", "text/xsl")).toBe("text/plain");
    expect(storedType("png", "multipart/x-mixed-replace; boundary=x")).toBe("image/png");
    expect(storedType("pdf", "")).toBe("application/pdf");
  });
  it("believes the claim only between a film and a voice note", () => {
    expect(storedType("webm", "audio/webm;codecs=opus")).toBe("audio/webm");
    expect(storedType("webm", "text/html")).toBe("video/webm");
  });
  it("accepts no other files", () => {
    for (const extension of ["html", "svg", "js", "xml", "exe", "", "constructor"])
      expect(storedType(extension, "image/png")).toBeNull();
  });
});

describe("isShownInBrowser", () => {
  it("shows pictures, films, sound and PDFs", () => {
    for (const type of ["image/jpeg", "IMAGE/PNG", "video/mp4", "audio/webm;codecs=opus", "application/pdf"])
      expect(isShownInBrowser(type)).toBe(true);
  });
  it("shows nothing that can run", () => {
    for (const type of [
      "text/html",
      "text/xsl",
      "text/xml",
      "image/svg+xml",
      "application/xhtml+xml",
      "multipart/x-mixed-replace",
      "application/octet-stream",
      "text/plain",
      "",
    ])
      expect(isShownInBrowser(type)).toBe(false);
  });
});
