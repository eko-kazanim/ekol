import { and, eq } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { pool, type Db } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import { createYear, getSchool } from "@/modules/school/years";

export type TestDb = NodePgDatabase<typeof schema>;

// Runs fn inside a transaction that is always rolled back, so tests share the dev database without leaving data.
export async function withRollback(fn: (db: TestDb) => Promise<void>) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await fn(drizzle(client, { schema, casing: "snake_case" }));
  } finally {
    await client.query("rollback");
    client.release();
  }
}

export async function seedYear(db: TestDb) {
  const [s] = await db.insert(schema.school).values({ name: "Test School" }).returning();
  const [year] = await db
    .insert(schema.academicYear)
    .values({ schoolId: s.id, name: "2026-2027", startsOn: "2026-09-01", endsOn: "2027-06-30" })
    .returning();
  const [cls] = await db
    .insert(schema.classroom)
    .values({ academicYearId: year.id, code: "2-A", teacherName: "Ayşe Öğretmen" })
    .returning();
  return { school: s, year, classroom: cls };
}

export async function insertActor(db: Db, role: schema.UserRole) {
  const id = crypto.randomUUID();
  await db.insert(schema.user).values({ id, name: role, email: `${id}@test.local`, role });
  return { id, role };
}

let yearSeq = 0;

// Gives a test its own open year in the seeded school; any earlier open year is closed directly.
export async function freshOpenYear(db: Db) {
  const s = await getSchool(db);
  await db
    .update(schema.academicYear)
    .set({ status: "CLOSED" })
    .where(and(eq(schema.academicYear.schoolId, s.id), eq(schema.academicYear.status, "OPEN")));
  const admin = await insertActor(db, "SCHOOL_ADMIN");
  const year = await createYear(db, admin, {
    name: `T${Date.now()}-${++yearSeq}`,
    startsOn: "2026-09-01",
    endsOn: "2027-06-30",
  });
  return { admin, year, school: s };
}
