export const SLA_WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
export const SLA_BILLING_OPTIONS = [
  "Monthly, after each month",
  "Monthly, in advance",
  "Quarterly, in advance",
  "On milestones",
  "One-time, upfront",
] as const;
export const SLA_SUPPORT_OPTIONS = [
  "Email and phone",
  "Email only",
  "Phone only",
  "Ticket portal and email",
] as const;

export type SlaBillingFrequency = "monthly" | "quarterly" | "milestone" | "one_time";
export type SlaBillingTiming = "after_period" | "in_advance" | "on_milestone" | "upfront";
export type SlaSupportChannel = "email_phone" | "email_only" | "phone_only" | "email_portal";

export function readSlaBillingChoice(value: unknown): { frequency: SlaBillingFrequency; timing: SlaBillingTiming; instruction: string } | null {
  switch (value) {
    case "Monthly, after each month": return { frequency: "monthly", timing: "after_period", instruction: "monthly, after each month" };
    case "Monthly, in advance": return { frequency: "monthly", timing: "in_advance", instruction: "monthly in advance" };
    case "Quarterly, in advance": return { frequency: "quarterly", timing: "in_advance", instruction: "quarterly in advance" };
    case "Quarterly, after each quarter": return { frequency: "quarterly", timing: "after_period", instruction: "quarterly, after each quarter" };
    case "On milestones": return { frequency: "milestone", timing: "on_milestone", instruction: "on the agreed milestones" };
    case "One-time, upfront": return { frequency: "one_time", timing: "upfront", instruction: "once, upfront" };
    default: return null;
  }
}

export function readSlaSupportChoice(value: unknown): SlaSupportChannel | null {
  switch (value) {
    case "Email and phone": return "email_phone";
    case "Email only": return "email_only";
    case "Phone only": return "phone_only";
    case "Ticket portal and email": return "email_portal";
    default: return null;
  }
}
export const SLA_HOUR_OPTIONS = Array.from({ length: 24 }, (_, index) => {
  const value = String(index + 1);
  return { value, label: `${value}:00${value === "24" ? " (midnight)" : ""}` };
});

export type SlaHoursRange = {
  dayFrom: string;
  dayTo: string;
  timeFrom: string;
  timeTo: string;
};

export function composeSlaHoursRange(range: SlaHoursRange): string {
  if (!SLA_WEEKDAYS.includes(range.dayFrom as (typeof SLA_WEEKDAYS)[number]) ||
      !SLA_WEEKDAYS.includes(range.dayTo as (typeof SLA_WEEKDAYS)[number])) return "";
  const hourFrom = Number(range.timeFrom);
  const hourTo = Number(range.timeTo);
  if (!SLA_HOUR_OPTIONS.some((option) => option.value === range.timeFrom) ||
      !SLA_HOUR_OPTIONS.some((option) => option.value === range.timeTo)) return "";
  const formatHour = (hour: number) => hour === 24 ? "12 midnight"
    : hour === 12 ? "12 noon"
      : hour > 12 ? `${hour - 12} pm` : `${hour} am`;
  const days = range.dayFrom === range.dayTo
    ? range.dayFrom.slice(0, 3)
    : `${range.dayFrom.slice(0, 3)}–${range.dayTo.slice(0, 3)}`;
  return `${days}, ${formatHour(hourFrom)}–${formatHour(hourTo)} IST`;
}
