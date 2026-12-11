// Fills an empty database with demo data for testers: accounts for every role, a catalog, four
// classes of students and six weeks of activity. Everything goes through the app's own services,
// so points, eco totals and the audit log are consistent with real use.
//
//   pnpm seed:demo                                        (database from .env)
//   pnpm exec tsx --env-file=.env.neon scripts/seed-demo.ts   (another database)
//
// It refuses to run on a database that already has users or students. Passwords are random and
// written to .env.demo-accounts (git-ignored), never printed.
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { count, eq } from "drizzle-orm";
import ExcelJS from "exceljs";
import { db, pool } from "@/lib/db";
import { environmentalReference, invitation, student, user, type UserRole } from "@/lib/db/schema";
import { DomainError } from "@/lib/errors";
import type { Actor } from "@/lib/policy";
import { approveBonus, proposeBonus, rejectBonus } from "@/modules/bonus/service";
import { activateCatalog, CATALOG_COLUMNS, createCatalogDraft, OTHER_CODE, setPointRange } from "@/modules/catalog/service";
import type { ProductCategory } from "@/modules/catalog/schema";
import { createGoal } from "@/modules/goals/service";
import { acceptInvitation, createInvitation, hashToken, INVITATION_TTL_MS } from "@/modules/identity/service";
import { requestCorrection } from "@/modules/items/corrections";
import { deliverItem } from "@/modules/items/delivery";
import { dropItem, markLabelsPrinted, registerItem } from "@/modules/items/service";
import { setClassTeacher } from "@/modules/school/classes";
import { applyImportBatch, createImportBatch, IMPORT_COLUMNS } from "@/modules/school/student-import";
import { listClassrooms } from "@/modules/school/students";
import { createYear, defaultYear, getOpenYear } from "@/modules/school/years";
import { createDevice } from "@/modules/screen/service";

const ACCOUNTS: { key: string; email: string; name: string; role: UserRole }[] = [
  { key: "DEMO_SYSADMIN", email: "sistem@demo.test", name: "Demo Sistem Yöneticisi", role: "SYSTEM_ADMIN" },
  { key: "DEMO_SCHOOL_ADMIN", email: "okul@demo.test", name: "Demo Okul Müdürü", role: "SCHOOL_ADMIN" },
  { key: "DEMO_OAB", email: "oab@demo.test", name: "Demo OAB Başkanı", role: "OAB_ADMIN" },
  { key: "DEMO_TEACHER", email: "ogretmen@demo.test", name: "Elif Kara", role: "TEACHER" },
  { key: "DEMO_PARENT", email: "veli@demo.test", name: "Demo Veli Gönüllü", role: "PARENT" },
];

// Illustrative values for the demo, not an official reference table.
const REFERENCES = [
  { reference_code: "KTP-01", category: "kitap", reference_name: "Çocuk romanı", co2_kg: 2.5, water_liter: 120, energy_kwh: 3, waste_kg: 0.4 },
  { reference_code: "KTP-02", category: "kitap", reference_name: "Resimli hikâye kitabı", co2_kg: 1.2, water_liter: 60, energy_kwh: 1.5, waste_kg: 0.2 },
  { reference_code: "KTP-03", category: "kitap", reference_name: "Test ve alıştırma kitabı", co2_kg: 3.1, water_liter: 150, energy_kwh: 4, waste_kg: 0.6 },
  { reference_code: "KTP-04", category: "kitap", reference_name: "Çocuk ansiklopedisi", co2_kg: 6, water_liter: 300, energy_kwh: 8, waste_kg: 1.2 },
  { reference_code: "OYN-01", category: "oyuncak", reference_name: "Plastik oyuncak araba", material: "plastik", co2_kg: 3.5, water_liter: 40, energy_kwh: 6, waste_kg: 0.3 },
  { reference_code: "OYN-02", category: "oyuncak", reference_name: "Peluş oyuncak", material: "kumaş", co2_kg: 4, water_liter: 900, energy_kwh: 3, waste_kg: 0.3 },
  { reference_code: "OYN-03", category: "oyuncak", reference_name: "Yapboz", material: "karton", co2_kg: 1.5, water_liter: 30, energy_kwh: 2, waste_kg: 0.4 },
  { reference_code: "OYN-04", category: "oyuncak", reference_name: "Kutu oyunu", material: "karton", co2_kg: 2.5, water_liter: 50, energy_kwh: 3, waste_kg: 0.8 },
  { reference_code: "KYF-01", category: "kıyafet", reference_name: "Pamuklu tişört", clothing_type: "tişört", co2_kg: 7, water_liter: 2700, energy_kwh: 5, waste_kg: 0.2 },
  { reference_code: "KYF-02", category: "kıyafet", reference_name: "Kot pantolon", clothing_type: "pantolon", co2_kg: 33, water_liter: 3800, energy_kwh: 15, waste_kg: 0.6 },
  { reference_code: "KYF-03", category: "kıyafet", reference_name: "Mont", clothing_type: "mont", co2_kg: 40, water_liter: 5000, energy_kwh: 20, waste_kg: 1.2 },
  { reference_code: "KYF-04", category: "kıyafet", reference_name: "Kazak", clothing_type: "kazak", co2_kg: 20, water_liter: 2500, energy_kwh: 10, waste_kg: 0.5 },
  { reference_code: "KYF-05", category: "kıyafet", reference_name: "Spor ayakkabı", clothing_type: "ayakkabı", co2_kg: 14, water_liter: 1200, energy_kwh: 8, waste_kg: 0.8 },
];

const RANGES: Record<ProductCategory, { bringMin: number; bringMax: number; takeMin: number; takeMax: number }> = {
  book: { bringMin: 5, bringMax: 10, takeMin: 3, takeMax: 8 },
  toy: { bringMin: 8, bringMax: 15, takeMin: 5, takeMax: 10 },
  clothing: { bringMin: 10, bringMax: 20, takeMin: 5, takeMax: 12 },
};

const CLASSES = [
  { code: "1-A", teacher: "Mehmet Aydın" },
  { code: "2-A", teacher: "Elif Kara" },
  { code: "3-B", teacher: "Zeynep Şahin" },
  { code: "4-A", teacher: "Ahmet Çelik" },
];
const FIRST = ["Ali", "Ayşe", "Mehmet", "Zeynep", "Emre", "Elif", "Can", "Defne", "Yusuf", "Ecrin", "Ömer", "Azra", "Kerem", "Nehir", "Eymen", "Asel"];
const LAST = ["Yılmaz", "Kaya", "Demir", "Şahin", "Çelik", "Yıldız", "Aydın", "Öztürk", "Arslan", "Doğan", "Kılıç", "Aslan", "Koç", "Kurt", "Özdemir", "Polat"];

async function workbook(columns: readonly string[], rows: Record<string, string | number | undefined>[]) {
  const wb = new ExcelJS.Workbook();
  const sheet = wb.addWorksheet("Sayfa1");
  sheet.addRow([...columns]);
  rows.forEach((r) => sheet.addRow(columns.map((c) => r[c] ?? "")));
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

const password = () => randomBytes(12).toString("base64url");

// School days of the last six weeks, 10:00 Istanbul time, oldest first.
function schoolDays(today: Date) {
  const days: Date[] = [];
  for (let back = 42; back >= 1; back--) {
    const d = new Date(today);
    d.setUTCDate(d.getUTCDate() - back);
    const weekday = d.getUTCDay();
    if (weekday === 0 || weekday === 6) continue;
    days.push(new Date(`${d.toISOString().slice(0, 10)}T10:00:00+03:00`));
  }
  return days;
}

async function main() {
  const [{ users }] = await db.select({ users: count() }).from(user);
  const [{ students }] = await db.select({ students: count() }).from(student);
  if (users > 0 || students > 0) {
    throw new Error("The database already has users or students; the demo seed only runs on an empty one.");
  }

  // The first admin comes from an invitation with no inviter, as scripts/invite-admin.mjs does.
  const credentials = new Map<string, string>();
  const actors = new Map<string, Actor>();
  const join = async (account: (typeof ACCOUNTS)[number], token: string) => {
    const secret = password();
    const { userId } = await acceptInvitation(db, token, secret);
    credentials.set(account.key, `${account.email} ${secret}`);
    actors.set(account.key, { id: userId, role: account.role });
  };
  const [sys, ...others] = ACCOUNTS;
  const sysToken = randomBytes(32).toString("base64url");
  await db.insert(invitation).values({
    email: sys.email,
    name: sys.name,
    role: sys.role,
    tokenHash: hashToken(sysToken),
    expiresAt: new Date(Date.now() + INVITATION_TTL_MS),
  });
  await join(sys, sysToken);
  for (const account of others) {
    const { token } = await createInvitation(db, actors.get("DEMO_SYSADMIN")!, account);
    await join(account, token);
  }
  const admin = actors.get("DEMO_SCHOOL_ADMIN")!;
  const oab = actors.get("DEMO_OAB")!;
  const teacher = actors.get("DEMO_TEACHER")!;
  const parent = actors.get("DEMO_PARENT")!;
  console.log("accounts: 5");

  const year = (await getOpenYear(db)) ?? (await createYear(db, admin, defaultYear()));
  console.log(`year: ${year.name}`);

  const draft = await createCatalogDraft(db, admin, "demo-katalog.xlsx", await workbook(CATALOG_COLUMNS, REFERENCES));
  if (!draft.versionId) throw new Error(`Catalog rejected: ${JSON.stringify(draft.errors)}`);
  await activateCatalog(db, admin, draft.versionId);
  const refs = await db
    .select()
    .from(environmentalReference)
    .where(eq(environmentalReference.catalogVersionId, draft.versionId));
  for (const r of refs) {
    const range = Object.values(OTHER_CODE).includes(r.referenceCode)
      ? { bringMin: 2, bringMax: 6, takeMin: 1, takeMax: 4 }
      : RANGES[r.category];
    await setPointRange(db, admin, r.referenceCode, range);
  }
  const catalogRefs = refs.filter((r) => !Object.values(OTHER_CODE).includes(r.referenceCode));
  console.log(`catalog: ${catalogRefs.length} references`);

  const studentRows = CLASSES.flatMap((c, ci) =>
    Array.from({ length: 8 }, (_, i) => ({
      school_number: String(100 + ci * 8 + i + 1),
      first_name: FIRST[(ci * 8 + i) % FIRST.length],
      last_name: LAST[(ci * 5 + i * 3) % LAST.length],
      class_code: c.code,
      teacher_name: c.teacher,
      active: "evet",
    })),
  );
  const batchId = await createImportBatch(db, admin, "demo-ogrenciler.xlsx", await workbook(IMPORT_COLUMNS, studentRows));
  await applyImportBatch(db, admin, batchId);
  const classes = await listClassrooms(db, admin, year.id);
  const ownClass = classes.find((c) => c.code === "2-A")!;
  await setClassTeacher(db, admin, ownClass.id, teacher.id);
  const enrolled = await db.select({ id: student.id, schoolNumber: student.schoolNumber }).from(student).orderBy(student.schoolNumber);
  console.log(`students: ${enrolled.length} in ${classes.length} classes`);

  // Intake on most school days; staff alternate between the parent volunteer and the teacher.
  const days = schoolDays(new Date());
  const items: { id: string; studentId: string; at: Date }[] = [];
  for (let i = 0; i < 42; i++) {
    const at = new Date(days[i % days.length].getTime() + (i % 3) * 20 * 60_000);
    const ref = catalogRefs[(i * 5) % catalogRefs.length];
    const range = RANGES[ref.category];
    const bringer = enrolled[(i * 7) % enrolled.length];
    try {
      const item = await registerItem(
        db,
        i % 2 ? parent : teacher,
        {
          studentId: bringer.id,
          category: ref.category,
          name: ref.name,
          attributes: {},
          referenceId: ref.id,
          bringPoints: Math.round((range.bringMin + range.bringMax) / 2),
          takePoints: Math.round((range.takeMin + range.takeMax) / 2),
        },
        at,
      );
      items.push({ id: item.id, studentId: bringer.id, at });
    } catch (error) {
      if (!(error instanceof DomainError)) throw error;
    }
  }
  // The newest few stay in the "waiting for labels" list.
  await markLabelsPrinted(db, admin, items.slice(0, -4).map((i) => i.id));
  console.log(`items: ${items.length}`);

  let delivered = 0;
  const deliveredIds: string[] = [];
  for (let i = 0; i < items.length - 6 && delivered < 16; i += 2) {
    const item = items[i];
    const receiver = enrolled.find((s, k) => s.id !== item.studentId && k === (i * 3 + 11) % enrolled.length) ?? enrolled[0];
    if (receiver.id === item.studentId) continue;
    try {
      await deliverItem(db, parent, { itemId: item.id, studentId: receiver.id }, new Date(Math.min(item.at.getTime() + 2 * 86_400_000, Date.now() - 3_600_000)));
      delivered++;
      deliveredIds.push(item.id);
    } catch (error) {
      if (!(error instanceof DomainError)) throw error;
    }
  }
  const undelivered = items.filter((i) => !deliveredIds.includes(i.id));
  await dropItem(db, admin, undelivered[0].id, "Yırtık, kullanılamaz durumda.");
  await dropItem(db, admin, undelivered[1].id, "Lekeli; temizlenemedi.");
  console.log(`delivered: ${delivered}, dropped: 2`);

  // Bonus: the teacher proposes for their own class (2-A holds school numbers 109–116); management decides.
  const ownStudents = enrolled.filter((s) => Number(s.schoolNumber) >= 109 && Number(s.schoolNumber) <= 116);
  const proposals = [
    { studentId: ownStudents[0].id, points: 10, reason: "Merkez gününde gönüllü görev aldı." },
    { studentId: ownStudents[1].id, points: 5, reason: "Sınıfında geri dönüşüm panosunu hazırladı." },
    { studentId: ownStudents[2].id, points: 10, reason: "Tüm sınıfı kampanyaya katılmaya teşvik etti." },
    { studentId: ownStudents[3].id, points: 8, reason: "Kütüphane köşesini düzenledi." },
  ];
  const bonuses = [];
  for (const p of proposals) bonuses.push(await proposeBonus(db, teacher, p));
  await approveBonus(db, admin, bonuses[0].id);
  await approveBonus(db, oab, bonuses[1].id);
  await rejectBonus(db, oab, bonuses[2].id, "Aynı gerekçeyle bu ay zaten bonus aldı.");
  console.log("bonus: 2 approved, 1 rejected, 1 pending");

  // A pending correction for the managers' list.
  await requestCorrection(db, parent, deliveredIds[0], { status: "IN_CENTER" }, "Yanlış öğrenciye teslim edildi.");

  await createGoal(db, admin, {
    scope: "STUDENT",
    title: "Yarıyıl sonuna kadar 40 puan",
    targetPoints: 40,
    startsOn: year.startsOn,
    endsOn: `${year.endsOn.slice(0, 4)}-01-23`,
    thresholdPercent: 75,
  });
  await createGoal(db, admin, {
    scope: "CLASS",
    title: "Sınıf başına 300 puan",
    targetPoints: 300,
    startsOn: year.startsOn,
    endsOn: year.endsOn,
    thresholdPercent: 75,
  });
  const screen = await createDevice(db, admin, { name: "Okul girişi TV" });
  console.log("goals: 2, screen: 1, correction request: 1");

  const lines = [
    "# Demo accounts created by scripts/seed-demo.ts. Share with testers; never commit.",
    ...ACCOUNTS.map((a) => `${a.key}=${credentials.get(a.key)}`),
    `DEMO_SCREEN_PATH=/screen/${screen.token}`,
  ];
  writeFileSync(".env.demo-accounts", `${lines.join("\n")}\n`);
  console.log("credentials written to .env.demo-accounts");
}

// The package is CommonJS, so no top-level await.
main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
