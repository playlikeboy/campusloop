import "server-only";

import type { getDb } from "@/server/db";

export type Db = ReturnType<typeof getDb>;
