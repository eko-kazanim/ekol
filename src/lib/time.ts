import { sql } from "drizzle-orm";

// Calendar days are Turkey days (BR-011). A day range [from, to] covers
// from 00:00 on `from` up to, but not including, 00:00 on the day after `to`.
export const dayStart = (day: string) => sql`(${day}::date::timestamp AT TIME ZONE 'Europe/Istanbul')`;
export const dayAfter = (day: string) => sql`((${day}::date + 1)::timestamp AT TIME ZONE 'Europe/Istanbul')`;

export const todayInTurkey = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date());

const dateTime = new Intl.DateTimeFormat("tr-TR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Istanbul" });
const dateOnly = new Intl.DateTimeFormat("tr-TR", { dateStyle: "short", timeZone: "Europe/Istanbul" });

export const formatDateTime = (d: Date | string) => dateTime.format(new Date(d));
export const formatDate = (d: Date | string) => dateOnly.format(new Date(d));
