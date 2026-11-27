import type { PgDatabase } from "drizzle-orm/pg-core";
import { drizzle, type NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

export const db = drizzle(pool, { schema, casing: "snake_case" });
export { pool };

// Accepts both the root db and a transaction, so services compose inside one transaction.
export type Db = PgDatabase<NodePgQueryResultHKT, typeof schema>;
