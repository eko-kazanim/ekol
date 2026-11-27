import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Actor } from "../policy";
import { auth } from "./auth";
import type { UserRole } from "./schema";

export type CurrentUser = Actor & { name: string; email: string };

// Not cached on purpose: a disabled account must lose access on its next request.
// With Cache Components, call this inside a <Suspense> boundary.
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const result = await auth.api.getSession({ headers: await headers() });
  if (!result || result.user.status !== "ACTIVE") return null;
  const { id, name, email, role } = result.user;
  return { id, name, email, role: role as UserRole };
}

export async function requireUser(): Promise<CurrentUser> {
  const current = await getCurrentUser();
  if (!current) redirect("/login");
  return current;
}
