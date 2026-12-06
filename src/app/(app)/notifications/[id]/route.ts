import { z } from "zod";
import { auth } from "@/lib/auth/auth";
import type { UserRole } from "@/lib/auth/schema";
import { db } from "@/lib/db";
import { openNotification } from "@/modules/notifications/service";

// Opening a notification marks it read and goes to the page it points to.
export async function GET(request: Request, { params }: RouteContext<"/notifications/[id]">) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session || session.user.status !== "ACTIVE") return new Response(null, { status: 401 });
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return new Response(null, { status: 404 });

  const opened = await openNotification(db, { id: session.user.id, role: session.user.role as UserRole }, id);
  if (!opened) return new Response(null, { status: 404 });
  return Response.redirect(new URL(opened.link, request.url), 303);
}
