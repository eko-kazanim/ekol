import { z } from "zod";
import { auth } from "@/lib/auth/auth";
import type { UserRole } from "@/lib/auth/schema";
import { db } from "@/lib/db";
import { can } from "@/lib/policy";
import { exportRawData } from "@/modules/reports/raw";

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session || session.user.status !== "ACTIVE") return new Response(null, { status: 401 });
  const actor = { id: session.user.id, role: session.user.role as UserRole };
  if (!can(actor, { type: "data.export" })) return new Response(null, { status: 403 });

  const year = z.uuid().safeParse(new URL(request.url).searchParams.get("year"));
  if (!year.success) return new Response(null, { status: 400 });

  return new Response(new Uint8Array(await exportRawData(db, actor, year.data)), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="ham-veri.xlsx"',
      "Cache-Control": "no-store",
    },
  });
}
