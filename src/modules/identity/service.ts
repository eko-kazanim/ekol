import { createHash, randomBytes, randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { and, desc, eq, gt } from "drizzle-orm";
import { writeAudit } from "@/lib/audit";
import { account, session, user, type UserRole } from "@/lib/auth/schema";
import type { Db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { authorize, type Actor } from "@/lib/policy";
import { notify } from "@/modules/notifications/service";
import { invitation } from "./schema";

export const INVITATION_TTL_MS = 72 * 60 * 60 * 1000;
export const MIN_PASSWORD_LENGTH = 8;

const INVALID_INVITATION = "Davet bağlantısı geçersiz, kullanılmış ya da süresi dolmuş.";

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export type NewInvitation = { email: string; name: string; role: UserRole };

export async function createInvitation(db: Db, actor: Actor, input: NewInvitation, now = new Date()) {
  authorize(actor, { type: "user.invite", role: input.role });
  const email = input.email.trim().toLowerCase();

  const [existingUser] = await db.select({ id: user.id }).from(user).where(eq(user.email, email));
  if (existingUser) throw new DomainError("Bu e-posta ile kayıtlı bir kullanıcı zaten var.");

  const [pending] = await db
    .select({ id: invitation.id })
    .from(invitation)
    .where(and(eq(invitation.email, email), eq(invitation.status, "PENDING")));
  if (pending) throw new DomainError("Bu e-postaya gönderilmiş bekleyen bir davet var; yeniden gönderin.");

  return insertInvitation(db, actor.id, { ...input, email }, now);
}

async function insertInvitation(db: Db, invitedBy: string, input: NewInvitation, now: Date) {
  const token = randomBytes(32).toString("base64url");
  const [row] = await db
    .insert(invitation)
    .values({
      email: input.email,
      name: input.name.trim(),
      role: input.role,
      tokenHash: hashToken(token),
      expiresAt: new Date(now.getTime() + INVITATION_TTL_MS),
      invitedBy,
    })
    .returning();
  await writeAudit(db, {
    actorUserId: invitedBy,
    action: "invitation.create",
    entityType: "invitation",
    entityId: row.id,
    after: { email: row.email, role: row.role },
  });
  return { invitation: row, token };
}

async function findPending(db: Db, id: string) {
  const [row] = await db
    .select()
    .from(invitation)
    .where(and(eq(invitation.id, id), eq(invitation.status, "PENDING")));
  if (!row) throw new DomainError("Bekleyen davet bulunamadı.");
  return row;
}

export async function revokeInvitation(db: Db, actor: Actor, id: string) {
  const row = await findPending(db, id);
  authorize(actor, { type: "user.invite", role: row.role });
  await db.update(invitation).set({ status: "REVOKED" }).where(eq(invitation.id, id));
  await writeAudit(db, {
    actorUserId: actor.id,
    action: "invitation.revoke",
    entityType: "invitation",
    entityId: id,
  });
}

// FR-AC-06: resending revokes the old link and issues a new one.
export async function resendInvitation(db: Db, actor: Actor, id: string, now = new Date()) {
  const row = await findPending(db, id);
  await revokeInvitation(db, actor, id);
  return insertInvitation(db, actor.id, { email: row.email, name: row.name, role: row.role }, now);
}

export async function findValidInvitation(db: Db, token: string, now = new Date()) {
  const [row] = await db
    .select({ id: invitation.id, email: invitation.email, name: invitation.name, role: invitation.role })
    .from(invitation)
    .where(
      and(
        eq(invitation.tokenHash, hashToken(token)),
        eq(invitation.status, "PENDING"),
        gt(invitation.expiresAt, now),
      ),
    );
  return row ?? null;
}

// FR-AC-04/05. The pending→accepted update is conditional, so two concurrent accepts cannot both win.
export async function acceptInvitation(db: Db, token: string, password: string, now = new Date()) {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new DomainError(`Parola en az ${MIN_PASSWORD_LENGTH} karakter olmalı.`);
  }
  // Reject bad tokens before paying for the deliberately slow password hash.
  if (!(await findValidInvitation(db, token, now))) throw new DomainError(INVALID_INVITATION);
  const passwordHash = await hashPassword(password);

  return db.transaction(async (tx) => {
    const userId = randomUUID();
    const [inv] = await tx
      .update(invitation)
      .set({ status: "ACCEPTED" })
      .where(
        and(
          eq(invitation.tokenHash, hashToken(token)),
          eq(invitation.status, "PENDING"),
          gt(invitation.expiresAt, now),
        ),
      )
      .returning();
    if (!inv) throw new DomainError(INVALID_INVITATION);

    // The link reached this mailbox, so the address counts as verified.
    await tx.insert(user).values({
      id: userId,
      name: inv.name,
      email: inv.email,
      emailVerified: true,
      role: inv.role,
    });
    // Same shape Better Auth writes on sign-up: a "credential" account keyed by the user id.
    await tx.insert(account).values({
      id: randomUUID(),
      accountId: userId,
      providerId: "credential",
      userId,
      password: passwordHash,
    });
    await tx.update(invitation).set({ acceptedUserId: userId }).where(eq(invitation.id, inv.id));
    await writeAudit(tx, {
      actorUserId: userId,
      action: "invitation.accept",
      entityType: "invitation",
      entityId: inv.id,
    });
    // FA §5.11: the admin who sent the invitation learns it was accepted.
    if (inv.invitedBy) {
      await notify(tx, [inv.invitedBy], {
        kind: "INVITATION_ACCEPTED",
        title: `${inv.name} daveti kabul etti`,
        link: "/admin/users",
        eventKey: `invitation-accepted:${inv.id}`,
      });
    }
    return { userId };
  });
}

// FR-AC-08: a disabled account keeps its history but cannot sign in; open sessions end now.
export async function disableUser(db: Db, actor: Actor, userId: string) {
  if (userId === actor.id) throw new DomainError("Kendi hesabınızı pasifleştiremezsiniz.");
  const [target] = await db.select().from(user).where(eq(user.id, userId));
  if (!target) throw new DomainError("Kullanıcı bulunamadı.");
  authorize(actor, { type: "user.disable", targetRole: target.role });
  if (target.status === "DISABLED") return;

  await db.update(user).set({ status: "DISABLED" }).where(eq(user.id, userId));
  await db.delete(session).where(eq(session.userId, userId));
  await writeAudit(db, {
    actorUserId: actor.id,
    action: "user.disable",
    entityType: "user",
    entityId: userId,
    before: { status: target.status },
    after: { status: "DISABLED" },
  });
}

export async function listUsersAndInvitations(db: Db, actor: Actor) {
  authorize(actor, { type: "user.manage" });
  const users = await db
    .select({ id: user.id, name: user.name, email: user.email, role: user.role, status: user.status })
    .from(user)
    .orderBy(user.name);
  const invitations = await db
    .select({
      id: invitation.id,
      name: invitation.name,
      email: invitation.email,
      role: invitation.role,
      expiresAt: invitation.expiresAt,
    })
    .from(invitation)
    .where(eq(invitation.status, "PENDING"))
    .orderBy(desc(invitation.createdAt));
  return { users, invitations };
}
