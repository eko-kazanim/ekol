import type { UserRole } from "../auth/schema";
import { ForbiddenError } from "../errors";

// The only place that decides who may do what (AD-06, AGENTS.md rule 4).
export type Actor = { id: string; role: UserRole };

export type Action =
  | { type: "user.manage" }
  | { type: "user.invite"; role: UserRole }
  | { type: "user.disable"; targetRole: UserRole }
  | { type: "year.manage" }
  | { type: "student.view" }
  | { type: "student.import" }
  // Environmental catalog uploads and per-product-type point ranges.
  | { type: "catalog.manage" }
  // Item intake, delivery and inventory; parents and teachers share these rights (FA §3.1).
  | { type: "item.work" }
  // FA §6.1: correcting an item directly. The staff member who created it may do so while it is
  // still in the centre; after that, and for anyone else, a manager's approval is needed.
  | { type: "item.correct"; createdBy: string; inCenter: boolean }
  // Deciding on correction requests and correcting any item directly (OAB: "düzeltme/onay").
  | { type: "correction.approve" }
  // FR-DL-05: single-use exception to a weekly take quota.
  | { type: "quota.exception" }
  | { type: "bonus.view" }
  // Teachers propose only for their own class: the student's class teacher account must be theirs.
  | { type: "bonus.propose"; classTeacherUserId: string | null }
  | { type: "bonus.approve" }
  | { type: "bonus.settings" }
  // Linking teacher accounts to classes.
  | { type: "class.manage" }
  // Creating and removing goals; viewing them falls under report.view.
  | { type: "goal.manage" }
  // Public screen devices, name display mode and everyday equivalents.
  | { type: "screen.manage" }
  // The audit report and the raw data export carry the most sensitive data (FA §8.1, §9.4).
  | { type: "report.audit" }
  | { type: "data.export" }
  | { type: "report.view" };

const ADMINS: UserRole[] = ["SYSTEM_ADMIN", "SCHOOL_ADMIN"];
const ALL_STAFF: UserRole[] = ["SYSTEM_ADMIN", "SCHOOL_ADMIN", "OAB_ADMIN", "TEACHER", "PARENT"];
const BONUS_ROLES: UserRole[] = ["SCHOOL_ADMIN", "OAB_ADMIN", "TEACHER"];
// FA §3: bonus approval sits with school and OAB management; teachers only propose.
const BONUS_APPROVERS: UserRole[] = ["SCHOOL_ADMIN", "OAB_ADMIN"];
const REPORT_ROLES: UserRole[] = ["SYSTEM_ADMIN", "SCHOOL_ADMIN", "OAB_ADMIN", "TEACHER"];

export function can(actor: Actor, action: Action): boolean {
  switch (action.type) {
    case "user.manage":
    case "year.manage":
    case "student.import":
    case "catalog.manage":
    case "quota.exception":
    case "bonus.settings":
    case "class.manage":
    case "goal.manage":
    case "screen.manage":
    case "report.audit":
    case "data.export":
      return ADMINS.includes(actor.role);
    case "bonus.propose":
      if (actor.role === "TEACHER") return action.classTeacherUserId === actor.id;
      return BONUS_APPROVERS.includes(actor.role);
    case "bonus.approve":
    case "correction.approve":
      return BONUS_APPROVERS.includes(actor.role);
    case "item.correct":
      if (BONUS_APPROVERS.includes(actor.role)) return true;
      return ALL_STAFF.includes(actor.role) && action.inCenter && action.createdBy === actor.id;
    case "user.invite":
      return actor.role === "SYSTEM_ADMIN" || (actor.role === "SCHOOL_ADMIN" && action.role !== "SYSTEM_ADMIN");
    case "user.disable":
      return actor.role === "SYSTEM_ADMIN" || (actor.role === "SCHOOL_ADMIN" && action.targetRole !== "SYSTEM_ADMIN");
    case "student.view":
    case "item.work":
      return ALL_STAFF.includes(actor.role);
    case "bonus.view":
      return BONUS_ROLES.includes(actor.role);
    case "report.view":
      return REPORT_ROLES.includes(actor.role);
  }
}

export function authorize(actor: Actor, action: Action): void {
  if (!can(actor, action)) throw new ForbiddenError();
}
