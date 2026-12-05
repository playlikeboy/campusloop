import { describe, expect, it } from "vitest";
import { DEFAULT_FLAGS, parseFlags } from "./platform-flags";

describe("parseFlags", () => {
  it("defaults when nothing is stored", () => {
    expect(parseFlags([])).toEqual(DEFAULT_FLAGS);
  });
  it("reads stored values", () => {
    expect(
      parseFlags([
        { key: "maintenance_banner", value: JSON.stringify({ enabled: true, message: "Down at 2am", tone: "warning" }) },
        { key: "signups_open", value: "false" },
      ])
    ).toEqual({ maintenance: { enabled: true, message: "Down at 2am", tone: "warning" }, signupsOpen: false });
  });
  it("survives junk", () => {
    const f = parseFlags([
      { key: "maintenance_banner", value: "{not json" },
      { key: "signups_open", value: "yes" },
    ]);
    expect(f.maintenance.enabled).toBe(false);
    expect(f.signupsOpen).toBe(true);
    expect(parseFlags([{ key: "maintenance_banner", value: JSON.stringify({ enabled: "true", tone: "purple" }) }]).maintenance).toEqual({ enabled: false, message: "", tone: "info" });
  });
});
