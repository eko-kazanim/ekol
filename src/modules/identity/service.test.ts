import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { auth } from "@/lib/auth/auth";
import { user, type UserRole } from "@/lib/auth/schema";
import { db } from "@/lib/db";
import { ForbiddenError } from "@/lib/errors";
import type { Actor } from "@/lib/policy";
import {
  acceptInvitation,
  createInvitation,
  disableUser,
  INVITATION_TTL_MS,
  resendInvitation,
  revokeInvitation,
} from "./service";

const PASSWORD = "correct-horse-battery";

// Tests commit to the throwaway test database, so each uses unique emails.
const email = () => `${randomUUID()}@test.local`;

async function insertActor(role: UserRole): Promise<Actor> {
  const id = randomUUID();
  await db.insert(user).values({ id, name: role, email: email(), role });
  return { id, role };
}

async function invite(actor: Actor, role: UserRole = "PARENT", now = new Date()) {
  return createInvitation(db, actor, { email: email(), name: "Test Kullanıcı", role }, now);
}

describe("AC-22 invitation links", () => {
  test("a valid link opens the account once; reuse is rejected", async () => {
    const admin = await insertActor("SCHOOL_ADMIN");
    const { token } = await invite(admin);

    await acceptInvitation(db, token, PASSWORD);
    await expect(acceptInvitation(db, token, PASSWORD)).rejects.toThrow(/geçersiz/);
  });

  test("an expired link is rejected", async () => {
    const admin = await insertActor("SCHOOL_ADMIN");
    const past = new Date(Date.now() - INVITATION_TTL_MS - 1000);
    const { token } = await invite(admin, "PARENT", past);

    await expect(acceptInvitation(db, token, PASSWORD)).rejects.toThrow(/geçersiz/);
  });

  test("a revoked link is rejected", async () => {
    const admin = await insertActor("SCHOOL_ADMIN");
    const { invitation, token } = await invite(admin);
    await revokeInvitation(db, admin, invitation.id);

    await expect(acceptInvitation(db, token, PASSWORD)).rejects.toThrow(/geçersiz/);
  });

  test("FR-AC-06 resending invalidates the old link", async () => {
    const admin = await insertActor("SCHOOL_ADMIN");
    const first = await invite(admin);
    const second = await resendInvitation(db, admin, first.invitation.id);

    await expect(acceptInvitation(db, first.token, PASSWORD)).rejects.toThrow(/geçersiz/);
    await expect(acceptInvitation(db, second.token, PASSWORD)).resolves.toHaveProperty("userId");
  });
});

describe("policy", () => {
  test("a school admin cannot invite a system admin", async () => {
    const admin = await insertActor("SCHOOL_ADMIN");
    await expect(invite(admin, "SYSTEM_ADMIN")).rejects.toBeInstanceOf(ForbiddenError);
  });

  test("a teacher cannot invite anyone", async () => {
    const teacher = await insertActor("TEACHER");
    await expect(invite(teacher, "PARENT")).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("FR-AC-08 disabled accounts", () => {
  test("an accepted account can sign in; once disabled it cannot", async () => {
    const admin = await insertActor("SCHOOL_ADMIN");
    const { invitation, token } = await invite(admin);
    const { userId } = await acceptInvitation(db, token, PASSWORD);

    // Proves the account row we write matches what Better Auth's password sign-in reads.
    const signedIn = await auth.api.signInEmail({ body: { email: invitation.email, password: PASSWORD } });
    expect(signedIn.user.id).toBe(userId);

    await disableUser(db, admin, userId);
    const [row] = await db.select({ status: user.status }).from(user).where(eq(user.id, userId));
    expect(row.status).toBe("DISABLED");
    await expect(
      auth.api.signInEmail({ body: { email: invitation.email, password: PASSWORD } }),
    ).rejects.toThrow();
  });
});
