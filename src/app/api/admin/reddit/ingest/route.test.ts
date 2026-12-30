import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/admin/_lib/guard", () => ({ requireAdminApi: vi.fn(async () => ({ authorized: true })) }));
const ingestRedditContent = vi.fn(async () => ({ success: true }));
vi.mock("@/server/reddit", () => ({
  getAllRedditSources: () => [],
  ingestRedditContent,
  redditClient: { isConfigured: () => true },
}));

const { GET, POST } = await import("./route");
const run = () => POST(new Request("http://x", { method: "POST", body: "{}" }));

afterEach(() => vi.unstubAllEnvs());

describe("the Reddit import switch", () => {
  it.each([undefined, "", "false", "1", "TRUE"])("refuses to run when it is %j", async (value) => {
    vi.stubEnv("REDDIT_INGEST_ENABLED", value);
    const res = await run();
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ code: "REDDIT_INGEST_DISABLED" });
    expect(ingestRedditContent).not.toHaveBeenCalled();
    expect(await (await GET()).json()).toMatchObject({ enabled: false });
  });

  it('runs when it is "true"', async () => {
    vi.stubEnv("REDDIT_INGEST_ENABLED", "true");
    expect((await run()).status).toBe(200);
    expect(ingestRedditContent).toHaveBeenCalledOnce();
  });
});
