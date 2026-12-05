import { vi } from "vitest";

/**
 * A programmable stand-in for the Drizzle client, for route tests that need
 * different rows per query (src/test/mock-db.ts returns one fixed list).
 *
 *   const db = createFakeDb();
 *   db.rows.posts = [post];                 // findFirst -> post, findMany -> [post]
 *   db.query.posts.findFirst.mockResolvedValueOnce(other);
 *   db.selectResults.push([{ count: 3 }]);  // next awaited db.select(...) chain
 *   db.updateResults.push([{ id: "p1" }]);  // next awaited db.update(...).returning()
 *
 * Every insert/update/delete call is recorded in `db.writes` with its table
 * and the values passed to `.values()` / `.set()`.
 */
type Row = Record<string, unknown>;
type Write = { op: "insert" | "update" | "delete"; table: unknown; data?: unknown };

function chain(onAwait: (state: { data?: unknown }) => unknown, record?: (state: { data?: unknown }) => void) {
  const state: { data?: unknown } = {};
  const proxy: unknown = new Proxy(() => {}, {
    get(_t, prop) {
      if (prop === "then" || prop === "catch" || prop === "finally") {
        record?.(state);
        const promise = Promise.resolve().then(() => onAwait(state));
        return (promise[prop as "then"] as (...args: unknown[]) => unknown).bind(promise);
      }
      return (...args: unknown[]) => {
        if ((prop === "values" || prop === "set") && args[0] !== undefined) state.data = args[0];
        return proxy;
      };
    },
  });
  return proxy;
}

export function createFakeDb() {
  const rows: Record<string, Row[]> = {};
  const tables = new Map<string, { findFirst: ReturnType<typeof vi.fn>; findMany: ReturnType<typeof vi.fn> }>();
  const query = new Proxy(
    {},
    {
      get(_t, name) {
        const key = String(name);
        let entry = tables.get(key);
        if (!entry) {
          entry = {
            findFirst: vi.fn(async () => rows[key]?.[0] ?? undefined),
            findMany: vi.fn(async () => rows[key] ?? []),
          };
          tables.set(key, entry);
        }
        return entry;
      },
    }
  ) as Record<string, { findFirst: ReturnType<typeof vi.fn>; findMany: ReturnType<typeof vi.fn> }>;

  const writes: Write[] = [];
  const selectResults: unknown[][] = [];
  const updateResults: unknown[][] = [];
  const insertResults: unknown[][] = [];
  const deleteResults: unknown[][] = [];

  const db = {
    rows,
    query,
    writes,
    selectResults,
    updateResults,
    insertResults,
    deleteResults,
    select: vi.fn(() => chain(() => selectResults.shift() ?? [])),
    selectDistinct: vi.fn(() => chain(() => selectResults.shift() ?? [])),
    insert: vi.fn((table: unknown) => {
      let recorded = false;
      return chain(
        (s) => insertResults.shift() ?? [{ id: "new-id", createdAt: new Date(), ...(s.data as Row) }],
        (s) => {
          if (!recorded) writes.push({ op: "insert", table, data: s.data });
          recorded = true;
        }
      );
    }),
    update: vi.fn((table: unknown) => {
      let recorded = false;
      return chain(
        (s) => updateResults.shift() ?? [s.data],
        (s) => {
          if (!recorded) writes.push({ op: "update", table, data: s.data });
          recorded = true;
        }
      );
    }),
    delete: vi.fn((table: unknown) => {
      let recorded = false;
      return chain(
        () => deleteResults.shift() ?? [],
        () => {
          if (!recorded) writes.push({ op: "delete", table });
          recorded = true;
        }
      );
    }),
    execute: vi.fn(async () => ({ rows: [] })),
  };
  return db;
}

export type FakeDb = ReturnType<typeof createFakeDb>;

/** A signed-in profile for `requireProfile` mocks. */
export function fakeProfile(overrides: Row = {}) {
  return {
    id: "me",
    userId: "user-me",
    username: "me",
    displayName: "Me",
    avatarUrl: null,
    role: "STUDENT",
    points: 10,
    institutionId: "inst-1",
    anonymousUsername: null,
    ...overrides,
  };
}
