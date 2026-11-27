import type { UserRole } from "@/lib/auth/schema";

export const ROLE_LABELS: Record<UserRole, string> = {
  SYSTEM_ADMIN: "Sistem yöneticisi",
  SCHOOL_ADMIN: "Okul yöneticisi",
  OAB_ADMIN: "OAB yöneticisi",
  TEACHER: "Öğretmen",
  PARENT: "Veli (görevli)",
};
