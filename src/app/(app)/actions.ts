"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { auth } from "@/lib/auth/auth";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { markTourSeen } from "@/modules/tour/service";
import { TOUR_KEYS } from "@/modules/tour/tours";

export async function signOutAction() {
  await auth.api.signOut({ headers: await headers() });
  redirect("/login");
}

export async function markTourSeenAction(key: string) {
  const me = await requireUser();
  const tour = z.enum(TOUR_KEYS).safeParse(key);
  if (tour.success) await markTourSeen(db, me, tour.data);
}
