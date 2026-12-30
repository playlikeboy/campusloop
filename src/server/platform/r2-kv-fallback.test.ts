import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: () => { throw new Error("no ctx"); } }));
vi.mock("@/server/db", () => ({ getDb: () => { throw new Error("no db"); } }));

import { getR2Object, putR2Object, deleteR2Object, sliceForRange, KV_MAX_BYTES } from "./r2";

function fakeKv() {
  const store = new Map<string, { value: ArrayBuffer; metadata: unknown }>();
  return {
    store,
    async put(key: string, value: Uint8Array, opts: { metadata: unknown }) {
      store.set(key, { value: value.slice().buffer, metadata: opts.metadata });
    },
    async getWithMetadata(key: string) {
      const hit = store.get(key);
      return hit ? { value: hit.value, metadata: hit.metadata } : { value: null, metadata: null };
    },
    async delete(key: string) {
      store.delete(key);
    },
  };
}

describe("KV media fallback (R2 off)", () => {
  const prevEnv = process.env.NODE_ENV;
  afterEach(() => {
    (globalThis as any).__env__ = undefined;
    (process.env as any).NODE_ENV = prevEnv;
  });

  it("stores, reads (with range) and deletes in production without R2", async () => {
    const kv = fakeKv();
    (globalThis as any).__env__ = { MEDIA_KV: kv };
    (process.env as any).NODE_ENV = "production";
    const bytes = new Uint8Array([1, 2, 3, 4, 5, 6]);

    const put = await putR2Object("posts/a.jpg", bytes, "image/jpeg", { owner: "u1" });
    expect(put).toMatchObject({ url: "/api/files/r2/posts/a.jpg", size: 6 });

    const got = await getR2Object("posts/a.jpg");
    expect(got?.contentType).toBe("image/jpeg");
    expect(Array.from(got!.body as Uint8Array)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(got?.customMetadata).toEqual({ owner: "u1" });

    const ranged = await getR2Object("posts/a.jpg", "bytes=2-3");
    expect(Array.from(ranged!.body as Uint8Array)).toEqual([3, 4]);
    expect(ranged?.range).toEqual({ offset: 2, length: 2 });

    await deleteR2Object("posts/a.jpg");
    expect(await getR2Object("posts/a.jpg")).toBeNull();
  });

  it("refuses files over the KV limit with a clear error", async () => {
    (globalThis as any).__env__ = { MEDIA_KV: fakeKv() };
    (process.env as any).NODE_ENV = "production";
    await expect(putR2Object("big.mp4", new Uint8Array(KV_MAX_BYTES + 1), "video/mp4")).rejects.toThrow(
      /FILE_TOO_LARGE_FOR_FALLBACK/
    );
  });

  it("sliceForRange handles open and out-of-range requests", () => {
    const d = new Uint8Array([9, 8, 7]);
    expect(Array.from(sliceForRange(d, "bytes=1-").body)).toEqual([8, 7]);
    expect(sliceForRange(d, "bytes=10-").range).toBeUndefined();
    expect(sliceForRange(d, null).body).toBe(d);
  });
});
