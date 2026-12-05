import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({ getAll: () => [], delete: vi.fn() })),
}));

import { GET, POST } from "./route";

function request(method = "GET") {
  return new NextRequest("https://campusloop.space/logout", {
    method,
    headers: {
      cookie: "hexclave-refresh-abc=x; cl_referred_by=riya; campusloop_ref=arjun; cl_session=s",
    },
  });
}

/** Cookies the response clears (Set-Cookie with an empty value / Max-Age=0). */
function cleared(res: Response): string[] {
  return res.headers
    .getSetCookie()
    .filter((c) => /max-age=0/i.test(c))
    .map((c) => c.split("=")[0]);
}

describe("/logout", () => {
  it("clears auth cookies but keeps the invite attribution cookies", async () => {
    for (const res of [await GET(request()), await POST(request("POST"))]) {
      const names = cleared(res);
      expect(names).toContain("hexclave-refresh-abc");
      expect(names).toContain("cl_session");
      expect(names).not.toContain("cl_referred_by");
      expect(names).not.toContain("campusloop_ref");
    }
  });
  it("tells the browser to drop cached pages and API responses", async () => {
    expect((await GET(request())).headers.get("Clear-Site-Data")).toBe('"cache"');
    expect((await POST(request("POST"))).headers.get("Clear-Site-Data")).toBe('"cache"');
  });
});
