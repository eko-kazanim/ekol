import { and, eq, gt, gte, isNotNull, lte, sql } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { formatDate } from "@/lib/time";
import { goal } from "@/modules/goals/schema";
import { computeGoalProgress } from "@/modules/goals/service";
import { invitation } from "@/modules/identity/schema";
import { classroom } from "@/modules/school/schema";
import { getOpenYear } from "@/modules/school/years";
import { notify, notifyEach, usersWho, type NewNotification } from "./service";

// Time-based notifications of FA §5.11 (goal thresholds, year closing, expired invitations).
// Until the pg-boss worker exists (AD-21) a page request runs the check at most every 10 minutes;
// the worker's scheduled job will call sweep() instead. Event keys make every run safe to repeat.

const DAY_MS = 24 * 60 * 60 * 1000;
export const YEAR_CLOSING_DAYS = 14;
// Goals that ended within this many days are still checked, so late points still notify.
const ENDED_GOAL_DAYS = 7;
const turkeyDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(d);

/** Runs sweep() if 10 minutes have passed; the conditional upsert lets only one caller win. */
export async function sweepIfDue(db: Db, now = new Date()) {
  const won = await db.execute(sql`
    INSERT INTO notification_sweep (id, swept_at) VALUES (1, ${now})
    ON CONFLICT (id) DO UPDATE SET swept_at = EXCLUDED.swept_at
    WHERE notification_sweep.swept_at <= ${now}::timestamptz - interval '10 minutes'
    RETURNING id`);
  if (won.rows.length === 0) return false;
  await sweep(db, now);
  return true;
}

export async function sweep(db: Db, now = new Date()) {
  await expiredInvitations(db, now);
  const year = await getOpenYear(db);
  if (!year) return;
  const today = turkeyDay(now);

  const daysLeft = Math.round((Date.parse(year.endsOn) - Date.parse(today)) / DAY_MS);
  if (daysLeft >= 0 && daysLeft <= YEAR_CLOSING_DAYS) {
    await notify(db, await usersWho(db, { type: "year.manage" }), {
      kind: "YEAR_CLOSING",
      title: `${year.name} eğitim yılı ${formatDate(year.endsOn)} tarihinde bitiyor; yıl kapatmayı planlayın.`,
      link: "/admin/years",
      eventKey: `year-closing:${year.id}`,
    });
  }
  await goalProgress(db, year.id, today);
}

async function expiredInvitations(db: Db, now: Date) {
  const rows = await db
    .select({ id: invitation.id, name: invitation.name, invitedBy: invitation.invitedBy })
    .from(invitation)
    .where(
      and(
        eq(invitation.status, "PENDING"),
        isNotNull(invitation.invitedBy),
        lte(invitation.expiresAt, now),
        // Only recent ones: the first run must not report every invitation that ever expired.
        gt(invitation.expiresAt, new Date(now.getTime() - ENDED_GOAL_DAYS * DAY_MS)),
      ),
    );
  await notifyEach(
    db,
    rows.map((r) => ({
      recipientUserId: r.invitedBy!,
      kind: "INVITATION_EXPIRED",
      title: `${r.name} için gönderilen davetin süresi doldu`,
      link: "/admin/users",
      eventKey: `invitation-expired:${r.id}`,
    })),
  );
}

/**
 * Admins (goal managers) get one notice per goal when the first entry passes the threshold and when
 * the first entry reaches the target. A class's linked teacher gets one per student of the class
 * (student goals) or for the class itself (class goals).
 */
async function goalProgress(db: Db, yearId: string, today: string) {
  const since = turkeyDay(new Date(Date.parse(today) - ENDED_GOAL_DAYS * DAY_MS));
  const goals = await db
    .select()
    .from(goal)
    .where(and(eq(goal.academicYearId, yearId), lte(goal.startsOn, today), gte(goal.endsOn, since)));
  if (goals.length === 0) return;

  const classes = await db
    .select({ id: classroom.id, code: classroom.code, teacherUserId: classroom.teacherUserId })
    .from(classroom)
    .where(eq(classroom.academicYearId, yearId));
  const teacherOf = (row: { id: string; classCode: string | null; student: unknown }) =>
    (row.student ? classes.find((c) => c.code === row.classCode) : classes.find((c) => c.id === row.id))?.teacherUserId;
  const admins = await usersWho(db, { type: "goal.manage" });

  for (const g of goals) {
    const { achieved, approaching } = await computeGoalProgress(db, g);
    const quoted = `“${g.title}”`;
    if (achieved.length + approaching.length > 0) {
      await notify(db, admins, {
        kind: "GOAL_APPROACHING",
        title: `${quoted} hedefinde ara eşiği geçenler var`,
        link: "/goals",
        eventKey: `goal-approaching:${g.id}`,
      });
    }
    if (achieved.length > 0) {
      await notify(db, admins, {
        kind: "GOAL_ACHIEVED",
        title: `${quoted} hedefine ulaşan ilk ${g.scope === "STUDENT" ? "öğrenci" : "sınıf"} var`,
        link: "/goals",
        eventKey: `goal-achieved:${g.id}`,
      });
    }

    const forTeachers: (NewNotification & { recipientUserId: string })[] = [];
    for (const [rows, level] of [
      [achieved, "achieved"],
      [approaching, "approaching"],
    ] as const) {
      for (const row of rows) {
        const teacher = teacherOf(row);
        if (!teacher) continue;
        const who = row.student ? row.name : `${row.name} sınıfı`;
        forTeachers.push({
          recipientUserId: teacher,
          kind: level === "achieved" ? "GOAL_ACHIEVED" : "GOAL_APPROACHING",
          title:
            level === "achieved"
              ? `${who} ${quoted} hedefine ulaştı (${row.points} puan)`
              : `${who} ${quoted} hedefine yaklaştı (%${row.percent})`,
          link: "/goals",
          eventKey: `goal:${g.id}:${row.id}:${level}`,
        });
      }
    }
    await notifyEach(db, forTeachers);
  }
}
