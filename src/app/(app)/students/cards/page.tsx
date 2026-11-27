import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { listClassrooms, listStudents } from "@/modules/school/students";
import { getOpenYear } from "@/modules/school/years";
import { PrintButton } from "./print-button";

// Student cards are printed once a year from the browser; product labels use server PDFs (AD-14).
export default function CardsPage({ searchParams }: PageProps<"/students/cards">) {
  return (
    <main className="mx-auto w-full max-w-[210mm] p-4 print:p-0">
      <Suspense fallback={<p>Yükleniyor…</p>}>
        <Cards searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Cards({ searchParams }: { searchParams: PageProps<"/students/cards">["searchParams"] }) {
  const me = await requireUser();
  const year = await getOpenYear(db);
  const { classroom: classroomId } = await searchParams;
  if (!year || typeof classroomId !== "string") notFound();

  const cls = (await listClassrooms(db, me, year.id)).find((c) => c.id === classroomId);
  if (!cls) notFound();
  const students = await listStudents(db, me, { yearId: year.id, classroomId });
  // The QR carries only the opaque card code, never personal data (NFR-SEC-06).
  const cards = await Promise.all(
    students.map(async (s) => ({
      ...s,
      svg: await QRCode.toString(s.cardCode, { type: "svg", margin: 0, errorCorrectionLevel: "M" }),
    })),
  );

  return (
    <>
      <div className="mb-4 flex items-center justify-between print:hidden">
        <h1 className="text-lg font-semibold">
          {cls.code} QR kartları ({cards.length})
        </h1>
        <PrintButton />
      </div>
      <div className="grid grid-cols-2 gap-[4mm] sm:grid-cols-3 print:grid-cols-3">
        {cards.map((c) => (
          <div
            key={c.id}
            className="flex break-inside-avoid flex-col items-center gap-1 rounded-lg border p-[3mm] text-center"
          >
            <div className="text-[9pt] font-medium">EKO-KÜLTÜR · {cls.code}</div>
            <div className="size-[32mm]" dangerouslySetInnerHTML={{ __html: c.svg }} />
            <div className="font-mono text-[10pt] tracking-wide">{c.cardCode}</div>
            <div className="text-[10pt]">
              {c.firstName} {c.lastName}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
