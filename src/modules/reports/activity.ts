import { eq, sql } from "drizzle-orm";
import { formatDate, formatDateTime } from "@/lib/time";
import { goal } from "@/modules/goals/schema";
import { computeGoalProgress } from "@/modules/goals/service";
import { describe } from "./school";
import { dateCond, yearCond } from "./sql";
import { num, type ReportDef } from "./types";

const BONUS_STATUS: Record<string, string> = { PENDING: "Onay bekliyor", APPROVED: "Onaylandı", REJECTED: "Reddedildi" };
const ROLE: Record<string, string> = {
  SYSTEM_ADMIN: "Sistem yöneticisi",
  SCHOOL_ADMIN: "Okul yöneticisi",
  OAB_ADMIN: "OAB yöneticisi",
  TEACHER: "Öğretmen",
  PARENT: "Veli",
};

/** Bonus raporu: proposed, approved and rejected; by proposer; with reasons. */
export const bonusReport: ReportDef = {
  key: "bonus",
  title: "Bonus raporu",
  description: "Önerilen, onaylanan ve reddedilen bonuslar; öneren kişiye göre dağılım ve gerekçeler.",
  filters: ["year", "dateRange", "classroom"],
  async compute(db, f) {
    const where = sql`${yearCond("b.academic_year_id", f)} AND ${dateCond("b.proposed_at", f)}
      ${f.classroomId ? sql`AND e.classroom_id = ${f.classroomId}` : sql``}`;
    const from = sql`
      FROM bonus_request b
      JOIN student s ON s.id = b.student_id
      LEFT JOIN enrollment e ON e.student_id = b.student_id AND e.academic_year_id = b.academic_year_id
      LEFT JOIN classroom c ON c.id = e.classroom_id
      JOIN "user" p ON p.id = b.proposed_by
      LEFT JOIN "user" d ON d.id = b.decided_by`;
    const [byProposer, list] = await Promise.all([
      db.execute<{ name: string; role: string; pending: number; approved: number; rejected: number; points: number }>(sql`
        SELECT p.name, p.role,
               count(*) FILTER (WHERE b.status = 'PENDING')::int AS pending,
               count(*) FILTER (WHERE b.status = 'APPROVED')::int AS approved,
               count(*) FILTER (WHERE b.status = 'REJECTED')::int AS rejected,
               coalesce(sum(b.points) FILTER (WHERE b.status = 'APPROVED'), 0)::int AS points
        ${from} WHERE ${where} GROUP BY p.id, p.name, p.role ORDER BY p.name`),
      db.execute<{
        proposed_at: string; student: string; class_code: string | null; points: number; status: string;
        reason: string; proposer: string; decider: string | null; decision_reason: string | null;
      }>(sql`
        SELECT b.proposed_at, s.first_name || ' ' || s.last_name AS student, c.code AS class_code, b.points, b.status,
               b.reason, p.name AS proposer, d.name AS decider, b.decision_reason
        ${from} WHERE ${where} ORDER BY b.proposed_at DESC LIMIT 2000`),
    ]);
    const total = (k: "pending" | "approved" | "rejected" | "points") => byProposer.rows.reduce((t, r) => t + r[k], 0);

    return {
      title: "Bonus raporu",
      scope: describe(f),
      summary: [
        { label: "Önerilen", value: String(total("pending") + total("approved") + total("rejected")) },
        { label: "Onaylanan", value: String(total("approved")) },
        { label: "Reddedilen", value: String(total("rejected")) },
        { label: "Onay bekleyen", value: String(total("pending")) },
        { label: "Onaylanan puan", value: num(total("points"), 0) },
      ],
      sections: [
        {
          title: "Öneren kişiye göre",
          columns: [
            { key: "name", label: "Öneren" },
            { key: "role", label: "Rol" },
            { key: "approved", label: "Onaylanan", numeric: true },
            { key: "rejected", label: "Reddedilen", numeric: true },
            { key: "pending", label: "Bekleyen", numeric: true },
            { key: "points", label: "Onaylanan puan", numeric: true },
          ],
          rows: byProposer.rows.map((r) => ({ ...r, role: ROLE[r.role] ?? r.role })),
        },
        {
          title: "Öneriler",
          columns: [
            { key: "proposed_at", label: "Tarih" },
            { key: "student", label: "Öğrenci" },
            { key: "class_code", label: "Sınıf" },
            { key: "points", label: "Puan", numeric: true },
            { key: "status", label: "Durum" },
            { key: "reason", label: "Gerekçe" },
            { key: "proposer", label: "Öneren" },
            { key: "decider", label: "Karar veren" },
            { key: "decision_reason", label: "Ret gerekçesi" },
          ],
          rows: list.rows.map((r) => ({ ...r, proposed_at: formatDateTime(r.proposed_at), status: BONUS_STATUS[r.status] ?? r.status })),
        },
      ],
    };
  },
};

/** Hedef raporu: threshold, achievers and participation per goal. */
export const goalsReport: ReportDef = {
  key: "goals",
  title: "Hedef raporu",
  description: "Her hedef için ara eşik, hak kazananlar, hedefe yaklaşanlar ve katılım oranı.",
  filters: ["year"],
  async compute(db, f) {
    const goals = await db.select().from(goal).where(eq(goal.academicYearId, f.yearId)).orderBy(goal.startsOn);
    const [{ students, classes }] = (await db.execute<{ students: number; classes: number }>(sql`
      SELECT (SELECT count(*) FROM enrollment WHERE academic_year_id = ${f.yearId})::int AS students,
             (SELECT count(*) FROM classroom WHERE academic_year_id = ${f.yearId})::int AS classes`)).rows;
    const progress = await Promise.all(goals.map((g) => computeGoalProgress(db, g)));

    return {
      title: "Hedef raporu",
      scope: `${goals.length} hedef`,
      summary: [
        { label: "Hedef sayısı", value: String(goals.length) },
        { label: "Hak kazanım (toplam)", value: String(progress.reduce((t, p) => t + p.achieved.length, 0)) },
      ],
      sections: [
        {
          title: "Hedefler",
          columns: [
            { key: "title", label: "Hedef" },
            { key: "scope", label: "Kimin" },
            { key: "dates", label: "Tarih" },
            { key: "target", label: "Hedef puan", numeric: true },
            { key: "threshold", label: "Ara eşik" },
            { key: "achieved", label: "Hak kazanan", numeric: true },
            { key: "approaching", label: "Yaklaşan", numeric: true },
            { key: "rate", label: "Hak kazanma oranı" },
          ],
          rows: goals.map((g, i) => {
            const population = g.scope === "STUDENT" ? students : classes;
            const achieved = progress[i].achieved.length;
            return {
              title: g.title,
              scope: g.scope === "STUDENT" ? "Öğrenci" : "Sınıf",
              dates: `${formatDate(g.startsOn)} – ${formatDate(g.endsOn)}`,
              target: g.targetPoints,
              threshold: `%${g.thresholdPercent}`,
              achieved,
              approaching: progress[i].approaching.length,
              rate: population ? `%${Math.round((achieved * 100) / population)}` : "—",
            };
          }),
        },
        {
          title: "Hak kazananlar",
          columns: [
            { key: "goal", label: "Hedef" },
            { key: "name", label: "Öğrenci / sınıf" },
            { key: "class_code", label: "Sınıf" },
            { key: "points", label: "Puan", numeric: true },
            { key: "percent", label: "Yüzde" },
          ],
          rows: goals.flatMap((g, i) =>
            progress[i].achieved.map((r) => ({
              goal: g.title,
              name: r.name,
              class_code: r.student ? r.classCode : null,
              points: r.points,
              percent: `%${r.percent}`,
            })),
          ),
        },
      ],
    };
  },
};

// Readable names for audit actions; unknown actions are shown as written.
const ACTIONS: Record<string, string> = {
  "invitation.create": "Davet oluşturuldu",
  "invitation.revoke": "Davet iptal edildi",
  "invitation.accept": "Davet kabul edildi",
  "user.disable": "Hesap pasifleştirildi",
  "year.create": "Eğitim yılı açıldı",
  "student.import": "Öğrenci içe aktarıldı",
  "catalog.activate": "Katalog aktifleştirildi",
  "point_range.set": "Puan aralığı değişti",
  "item.drop": "Ürün düşüldü",
  "correction.apply": "Ürün düzeltildi",
  "correction.request": "Düzeltme talep edildi",
  "correction.reject": "Düzeltme talebi reddedildi",
  "quota_exception.grant": "Kota istisnası verildi",
  "quota_exception.use": "Kota istisnası kullanıldı",
  "bonus.propose": "Bonus önerildi",
  "bonus.approve": "Bonus onaylandı",
  "bonus.reject": "Bonus reddedildi",
  "bonus_setting.update": "Bonus sınırları değişti",
  "classroom.set_teacher": "Sınıf öğretmeni bağlandı",
  "goal.create": "Hedef oluşturuldu",
  "goal.delete": "Hedef silindi",
  "screen.create": "Ekran oluşturuldu",
  "screen.revoke": "Ekran iptal edildi",
  "screen.name_mode": "Ekran isim gösterimi değişti",
  "screen.equivalent": "Günlük yaşam karşılığı değişti",
  "report.export": "Rapor indirildi",
  "data.export": "Ham veri indirildi",
};

export const AUDIT_ACTION_GROUPS: Record<string, string> = {
  invitation: "Davetler",
  user: "Hesaplar",
  year: "Eğitim yılı",
  student: "Öğrenci aktarımı",
  catalog: "Katalog",
  point_range: "Puan aralıkları",
  item: "Ürün düşme",
  correction: "Düzeltmeler",
  quota_exception: "Kota istisnaları",
  bonus: "Bonus",
  bonus_setting: "Bonus ayarları",
  classroom: "Sınıf-öğretmen",
  goal: "Hedefler",
  screen: "Ekranlar",
  report: "Rapor indirmeleri",
  data: "Ham veri indirmeleri",
};

const short = (v: unknown) => {
  if (v === null || v === undefined) return "";
  const text = JSON.stringify(v);
  return text.length > 160 ? `${text.slice(0, 157)}…` : text;
};

/** Denetim raporu (admins only): critical changes with who, when, before/after and reason (FA §9.4). */
export const auditReport: ReportDef = {
  key: "audit",
  title: "Denetim raporu",
  description: "Kritik işlemler: davetler, hesaplar, istisnalar, düşmeler, ayar değişiklikleri, dışa aktarmalar.",
  filters: ["dateRange", "action"],
  adminOnly: true,
  async compute(db, f) {
    const where = sql`${dateCond("a.at", f)} ${f.action ? sql`AND split_part(a.action, '.', 1) = ${f.action}` : sql``}`;
    const rows = await db.execute<{
      at: string; actor: string | null; action: string; entity_type: string; entity_id: string; reason: string | null; before: unknown; after: unknown;
    }>(sql`
      SELECT a.at, u.name AS actor, a.action, a.entity_type, a.entity_id, a.reason, a.before, a.after
      FROM audit_log a LEFT JOIN "user" u ON u.id = a.actor_user_id
      WHERE ${where}
      ORDER BY a.at DESC
      LIMIT 2000`);

    return {
      title: "Denetim raporu",
      scope: [describe(f), f.action ? AUDIT_ACTION_GROUPS[f.action] : null].filter(Boolean).join(" · "),
      summary: [{ label: "Kayıt", value: String(rows.rows.length) }],
      sections: [
        {
          title: "İşlemler",
          note: rows.rows.length === 2000 ? "Son 2000 kayıt gösteriliyor; tarih aralığını daraltın." : undefined,
          columns: [
            { key: "at", label: "Zaman" },
            { key: "actor", label: "Kişi" },
            { key: "action", label: "İşlem" },
            { key: "reason", label: "Gerekçe" },
            { key: "before", label: "Önce" },
            { key: "after", label: "Sonra" },
          ],
          rows: rows.rows.map((r) => ({
            at: formatDateTime(r.at),
            actor: r.actor ?? "Sistem",
            action: ACTIONS[r.action] ?? r.action,
            reason: r.reason,
            before: short(r.before),
            after: short(r.after),
          })),
        },
      ],
    };
  },
};
