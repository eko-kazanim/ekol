import { and, count, desc, eq, isNull } from "drizzle-orm";
import { user } from "@/lib/auth/schema";
import type { Db } from "@/lib/db";
import { can, type Action, type Actor } from "@/lib/policy";
import { notification } from "./schema";

export type NotificationKind =
  | "BONUS_PENDING"
  | "BONUS_APPROVED"
  | "BONUS_REJECTED"
  | "GOAL_APPROACHING"
  | "GOAL_ACHIEVED"
  | "YEAR_CLOSING"
  | "INVITATION_ACCEPTED"
  | "INVITATION_EXPIRED"
  | "CORRECTION_PENDING"
  | "CORRECTION_APPROVED"
  | "CORRECTION_REJECTED";

export type NewNotification = { kind: NotificationKind; title: string; link?: string; eventKey: string };

/** Writes one notification per recipient; a repeated event for the same person is ignored. */
export async function notify(db: Db, recipientIds: string[], n: NewNotification) {
  await notifyEach(db, [...new Set(recipientIds)].map((recipientUserId) => ({ recipientUserId, ...n })));
}

/** Several different notifications in one insert (the sweep writes one per student or class). */
export async function notifyEach(db: Db, rows: (NewNotification & { recipientUserId: string })[]) {
  if (rows.length === 0) return;
  await db.insert(notification).values(rows).onConflictDoNothing();
}

/** Active users the policy allows to do `action`; who gets a notification is a policy question. */
export async function usersWho(db: Db, action: Action) {
  const rows = await db.select({ id: user.id, role: user.role }).from(user).where(eq(user.status, "ACTIVE"));
  return rows.filter((u) => can(u, action)).map((u) => u.id);
}

export async function listNotifications(db: Db, actor: Actor) {
  return db
    .select()
    .from(notification)
    .where(eq(notification.recipientUserId, actor.id))
    .orderBy(desc(notification.createdAt))
    .limit(100);
}

export async function unreadCount(db: Db, actor: Actor) {
  const [{ n }] = await db
    .select({ n: count() })
    .from(notification)
    .where(and(eq(notification.recipientUserId, actor.id), isNull(notification.readAt)));
  return n;
}

/** Marks the actor's own notification read and returns where it points; null for anyone else's. */
export async function openNotification(db: Db, actor: Actor, id: string) {
  const [row] = await db
    .select({ link: notification.link, readAt: notification.readAt })
    .from(notification)
    .where(and(eq(notification.id, id), eq(notification.recipientUserId, actor.id)));
  if (!row) return null;
  if (!row.readAt) await db.update(notification).set({ readAt: new Date() }).where(eq(notification.id, id));
  return { link: row.link ?? "/notifications" };
}

export async function markAllRead(db: Db, actor: Actor) {
  await db
    .update(notification)
    .set({ readAt: new Date() })
    .where(and(eq(notification.recipientUserId, actor.id), isNull(notification.readAt)));
}
