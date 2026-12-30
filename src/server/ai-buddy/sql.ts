import { type SQL, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

/**
 * SQL guard for queries over content: true when the author is not one of
 * CampusLoop's AI personas. Use it wherever activity is counted or ranked
 * (trending, "N people posted today", leaderboards) so the app never looks
 * busier than it is. Anonymous content (null author) passes.
 */
export function notAiAuthor(authorColumn: AnyPgColumn | SQL): SQL {
  return sql`not exists (select 1 from user_profiles ai_u where ai_u.id = ${authorColumn} and ai_u.is_ai)`;
}
