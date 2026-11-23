export function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

export function isoDate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function todayStr(now: Date = new Date()): string {
  return isoDate(now);
}

export function isCalendarDate(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === iso;
}

export function niceDate(iso: string): string {
  if (!isCalendarDate(iso)) return "";
  const date = new Date(`${iso}T00:00:00`);
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
}

export function parseStoredDate(iso: string): Date {
  return new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T00:00:00` : iso);
}

export function fmtMemberSince(iso: string): string {
  if (!iso) return "—";
  const date = parseStoredDate(iso);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export function isoOfDate(date: Date | null): string {
  if (!date || Number.isNaN(date.getTime())) return "";
  return isoDate(date);
}
