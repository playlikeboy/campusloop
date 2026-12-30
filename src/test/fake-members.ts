import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import type { FakeDb } from "./fake-db";

/**
 * A community_members table that keeps its rows between calls, on top of
 * `createFakeDb()`, which only records writes. With it a test can leave a club,
 * join it again and look at the row that is left.
 *
 *   const members = keepMembers(db, [{ communityId: "club", userId: "me", status: "BANNED" }]);
 *   await leave();
 *   expect(members()).toMatchObject([{ status: "BANNED" }]);
 */
type MemberRow = Record<string, unknown> & { communityId: string; userId: string; status: string };

const clubMember = (userId: string, role: string, status: string) => ({
  communityId: "club",
  userId,
  role,
  status,
  user: { id: userId, username: userId, displayName: userId },
});

/** The rows of a club that "founder" created: one person of every kind. */
export const CLUB_MEMBERS = [
  clubMember("founder", "ADMIN", "ACTIVE"),
  clubMember("student", "MEMBER", "ACTIVE"),
  clubMember("newcomer", "MEMBER", "PENDING"),
  clubMember("banned-admin", "ADMIN", "BANNED"),
];

const camelCase = (column: string) => column.replace(/_(\w)/g, (_all, letter: string) => letter.toUpperCase());

/** Tells which rows fit the `column = value` and `column <> value` pairs of a WHERE clause. */
function matcher(where: SQL): (row: MemberRow) => boolean {
  const { sql, params } = new PgDialect().sqlToQuery(where);
  if (sql === "false") return () => false;
  const pairs = [...sql.matchAll(/"(\w+)" (=|<>) \$(\d+)/g)];
  return (row) =>
    pairs.every(([, column, sign, index]) => (row[camelCase(column)] === params[Number(index) - 1]) === (sign === "="));
}

export function keepMembers(db: FakeDb, initial: MemberRow[] = []): () => MemberRow[] {
  let rows = initial.map((row, index) => ({ id: `member-${index}`, role: "MEMBER", ...row }));

  db.query.communityMembers.findFirst.mockImplementation(async ({ where }: { where: SQL }) => rows.find(matcher(where)));
  db.query.communityMembers.findMany.mockImplementation(async ({ where }: { where: SQL }) => rows.filter(matcher(where)));
  db.insert.mockImplementation(() => ({
    values: async (row: MemberRow) => {
      rows = [...rows, { id: `member-${rows.length}`, role: "MEMBER", ...row }];
    },
  }));
  db.delete.mockImplementation(() => ({
    where: (where: SQL) => {
      const fits = matcher(where);
      const removed = rows.filter(fits);
      rows = rows.filter((row) => !fits(row));
      return Object.assign(Promise.resolve(), { returning: async () => removed });
    },
  }));
  return () => rows;
}
