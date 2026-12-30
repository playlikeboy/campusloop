import { describe, expect, it } from "vitest";
import { boundaryCheck, countByCheck, featurePairs, importEdges, runChecks, type SourceFile } from "./checks";

const file = (path: string, text: string): SourceFile => ({ path, text });
const names = (files: SourceFile[]): string[] => runChecks(files).map((f) => f.check);

describe("importEdges", () => {
  it("reads static, dynamic, side-effect and relative imports", () => {
    const edges = importEdges(
      file(
        "src/features/feed/components/feed.tsx",
        `import { a } from "@/lib/a";\nimport "@/ui/b.css";\nimport type { C } from "../lib/c";\nconst d = import("@/features/chat/d");\nimport x from "react";`
      )
    );
    expect(edges.map((e) => [e.to, e.typeOnly])).toEqual([
      ["src/lib/a", false],
      ["src/ui/b.css", false],
      ["src/features/feed/lib/c", true],
      ["src/features/chat/d", false],
    ]);
  });

  it("treats a list of inline type names as type-only", () => {
    const [edge] = importEdges(file("src/lib/a.ts", `import { type A, type B as C } from "@/server/db/schema";`));
    expect(edge.typeOnly).toBe(true);
  });
});

describe("boundaryCheck", () => {
  const check = (from: string, to: string, typeOnly = false, action = false): string | null =>
    boundaryCheck({ from, to, typeOnly }, () => action);

  it("lets a feature use itself, base features, ui, lib and config", () => {
    for (const to of ["src/features/feed/lib/x", "src/features/session/y", "src/ui/button", "src/lib/a", "src/config/nav"]) {
      expect(check("src/features/feed/components/a.tsx", to)).toBeNull();
    }
  });

  it("stops a feature from importing another feature, a route or server code", () => {
    expect(check("src/features/feed/a.tsx", "src/features/chat/b")).toBe("feature-imports-feature");
    expect(check("src/features/feed/a.tsx", "src/app/feeds/page")).toBe("feature-imports-route");
    expect(check("src/features/feed/a.tsx", "src/server/feed/feed")).toBe("feature-imports-server-code");
  });

  it("allows types and server actions from server", () => {
    expect(check("src/features/feed/a.tsx", "src/server/feed/feed", true)).toBeNull();
    expect(check("src/features/feed/a.tsx", "src/server/feed/actions", false, true)).toBeNull();
    expect(check("src/lib/a.ts", "src/server/db/schema", true)).toBeNull();
  });

  it("keeps ui, lib and server free of what sits above them", () => {
    expect(check("src/ui/a.tsx", "src/server/x", true)).toBe("ui-imports-server");
    expect(check("src/lib/a.ts", "src/ui/x")).toBe("lib-imports-ui");
    expect(check("src/server/a.ts", "src/features/feed/x", true)).toBe("server-imports-features");
  });

  it("keeps database imports out of routes", () => {
    expect(check("src/app/feeds/page.tsx", "src/server/db")).toBe("app-imports-database");
    expect(check("src/app/feeds/page.tsx", "src/server/feed/feed")).toBeNull();
  });
});

describe("runChecks", () => {
  it("finds a write route without a guard and accepts one with a guard", () => {
    const open = file("src/app/api/a/route.ts", "export async function POST() { return Response.json({}); }");
    const guarded = file("src/app/api/b/route.ts", "export async function POST() { const a = await requireProfile(); return a; }");
    expect(names([open])).toContain("write-route-without-guard");
    expect(names([guarded])).not.toContain("write-route-without-guard");
  });

  it("does not count a guard that is only mentioned in a comment", () => {
    const route = file("src/app/api/a/route.ts", "// requireProfile is not needed\nexport async function POST() {}");
    expect(names([route])).toContain("write-route-without-guard");
  });

  it("finds client pages, code beside routes, long files and wrong file names", () => {
    expect(names([file("src/app/a/page.tsx", `"use client";\nexport default function A() {}`)])).toEqual(["client-page"]);
    expect(names([file("src/app/a/widget.tsx", "export const a = 1;")])).toEqual(["app-holds-code"]);
    expect(names([file("src/lib/a.ts", "\n".repeat(401))])).toEqual(["long-file"]);
    expect(names([file("src/lib/MyFile.ts", "")])).toEqual(["file-name"]);
  });

  it("ignores test files, except for their names", () => {
    expect(names([file("src/lib/a.test.ts", `import { x } from "@/ui/x";${"\n".repeat(500)}`)])).toEqual([]);
  });

  it("counts by check and lists the feature pairs once", () => {
    const findings = runChecks([
      file("src/features/feed/a.tsx", `import a from "@/features/chat/a";\nimport b from "@/features/chat/b";`),
    ]);
    expect(countByCheck(findings)).toEqual({ "feature-imports-feature": 2 });
    expect(featurePairs(findings)).toEqual(["feed>chat"]);
  });
});
