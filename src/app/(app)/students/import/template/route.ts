import { auth } from "@/lib/auth/auth";
import { can } from "@/lib/policy";
import type { UserRole } from "@/lib/auth/schema";
import { buildTemplate } from "@/modules/school/student-import";

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session || session.user.status !== "ACTIVE") return new Response(null, { status: 401 });
  if (!can({ id: session.user.id, role: session.user.role as UserRole }, { type: "student.import" })) {
    return new Response(null, { status: 403 });
  }

  return new Response(await buildTemplate(), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="ogrenci-sablonu.xlsx"',
    },
  });
}
