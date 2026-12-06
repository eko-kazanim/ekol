import { auth } from "@/lib/auth/auth";
import type { UserRole } from "@/lib/auth/schema";
import { db } from "@/lib/db";
import { ForbiddenError } from "@/lib/errors";
import { exportReport, findReport, parseFilters } from "@/modules/reports";
import { getOpenYear } from "@/modules/school/years";

const TYPES = {
  pdf: "application/pdf",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
} as const;

export async function GET(request: Request, { params }: RouteContext<"/reports/[key]/export">) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session || session.user.status !== "ACTIVE") return new Response(null, { status: 401 });
  const actor = { id: session.user.id, role: session.user.role as UserRole };

  const def = findReport((await params).key);
  const search = Object.fromEntries(new URL(request.url).searchParams);
  const format = search.format;
  if (!def || (format !== "pdf" && format !== "xlsx")) return new Response(null, { status: 404 });
  const { filters, missing } = parseFilters(def, search, (await getOpenYear(db))?.id ?? null);
  if (missing) return new Response("Rapor için gerekli seçim yapılmadı.", { status: 400 });

  let file;
  try {
    file = await exportReport(db, actor, def, filters, format);
  } catch (e) {
    if (e instanceof ForbiddenError) return new Response(null, { status: 403 });
    throw e;
  }
  const name = `${def.key}-rapor.${format}`;
  return new Response(new Uint8Array(file), {
    headers: {
      "Content-Type": TYPES[format],
      "Content-Disposition": `${format === "pdf" ? "inline" : "attachment"}; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}
