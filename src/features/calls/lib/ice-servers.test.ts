import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_ICE_SERVERS, getIceServers, parseIceServers } from "./ice-servers";

const turn = { urls: "turn:turn.example.com:3478", username: "u", credential: "c" };
let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("ICE servers", () => {
  it.each([undefined, "", "   "])("uses the STUN defaults without a warning when unset (%j)", (raw) => {
    expect(parseIceServers(raw)).toBe(DEFAULT_ICE_SERVERS);
    expect(warn).not.toHaveBeenCalled();
  });

  it("reads STUN and TURN servers", () => {
    const raw = JSON.stringify([{ urls: ["stun:a.example.com", "stuns:b.example.com:5349"] }, turn]);
    expect(parseIceServers(raw)).toEqual([
      { urls: ["stun:a.example.com", "stuns:b.example.com:5349"] },
      { ...turn, urls: [turn.urls] },
    ]);
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([
    ["not JSON", "turn:turn.example.com"],
    ["an object", JSON.stringify(turn)],
    ["an empty list", "[]"],
    ["a missing url", '[{"username":"u"}]'],
    ["an empty url list", '[{"urls":[]}]'],
    ["another protocol", '[{"urls":"https://example.com"}]'],
    ["TURN without a password", '[{"urls":"turn:turn.example.com","username":"u"}]'],
    ["one bad entry among good ones", JSON.stringify([turn, { urls: 5 }])],
  ])("ignores %s and warns", (_name, raw) => {
    expect(parseIceServers(raw)).toBe(DEFAULT_ICE_SERVERS);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("never prints the value, which can hold a password", () => {
    parseIceServers('[{"urls":"turn:turn.example.com","credential":"hunter2"}]');
    expect(JSON.stringify(warn.mock.calls)).not.toContain("hunter2");
  });

  it("reads NEXT_PUBLIC_ICE_SERVERS", () => {
    vi.stubEnv("NEXT_PUBLIC_ICE_SERVERS", JSON.stringify([turn]));
    expect(getIceServers()).toEqual([{ ...turn, urls: [turn.urls] }]);
  });
});
