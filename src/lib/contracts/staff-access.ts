import { isAdminEmail } from "./admins";

export const STAFF_EMAIL_LIMIT = 100;

export type StaffAccessLists = {
  admins: string[];
  lawyers: string[];
};

export type StaffAccessUpdate = StaffAccessLists & {
  revision: string;
};

export function staffIsAdmin(email: string | null | undefined, access: StaffAccessLists): boolean {
  return isAdminEmail(email, access.admins);
}

export function staffCanReview(email: string | null | undefined, access: StaffAccessLists): boolean {
  return staffIsAdmin(email, access) || isAdminEmail(email, access.lawyers);
}

const EMAIL_PATTERN = /^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@(?:[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?\.)+[A-Z]{2,63}$/i;
const REVISION_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function normalizeStaffEmail(value: string): string | null {
  const email = value.trim().toLowerCase();
  return email.length <= 254 && EMAIL_PATTERN.test(email) ? email : null;
}

export function readStaffEmailList(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > STAFF_EMAIL_LIMIT) return null;
  const emails = new Set<string>();
  for (const item of value) {
    if (typeof item !== "string") return null;
    const email = normalizeStaffEmail(item);
    if (!email) return null;
    emails.add(email);
  }
  return [...emails];
}

export function bootstrapStaffEmailList(value: string | undefined): string[] {
  if (!value) return [];
  const emails = new Set<string>();
  for (const item of value.split(",")) {
    const email = normalizeStaffEmail(item);
    if (email) emails.add(email);
    if (emails.size === STAFF_EMAIL_LIMIT) break;
  }
  return [...emails];
}

export function readStaffAccessUpdate(value: unknown): StaffAccessUpdate | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  if (Object.keys(row).some((key) => !["admins", "lawyers", "revision"].includes(key))) return null;
  if (typeof row.revision !== "string" || !REVISION_PATTERN.test(row.revision)) return null;
  const admins = readStaffEmailList(row.admins);
  const lawyers = readStaffEmailList(row.lawyers);
  if (!admins || !lawyers) return null;
  return { admins, lawyers, revision: row.revision };
}

export function staffAccessUpdateError(
  actorEmail: string | null | undefined,
  current: StaffAccessLists,
  next: StaffAccessLists,
): "forbidden" | "last_admin" | "cannot_remove_self" | null {
  const actor = actorEmail ? normalizeStaffEmail(actorEmail) : null;
  if (!actor || !current.admins.includes(actor)) return "forbidden";
  if (next.admins.length === 0) return "last_admin";
  if (!next.admins.includes(actor)) return "cannot_remove_self";
  return null;
}
