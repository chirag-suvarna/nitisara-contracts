import type { SlaRole } from "./paragraph";

export const SLA_INTAKE_STEPS = [
  { id: "details", label: "Deal details", heading: "Deal details" },
  { id: "match", label: "Quick questions", heading: "Quick questions" },
  { id: "money", label: "Money", heading: "Money & contact" },
  { id: "hours", label: "Days & hours", heading: "Days & hours" },
] as const;

export const SLA_ROLE_OPTIONS: readonly { value: SlaRole; label: string }[] = [
  { value: "provider", label: "I provide the service" },
  { value: "customer", label: "I receive the service" },
];

export type SlaCustomerType = "none" | "bank_nbfc" | "insurer" | "sebi" | "telecom" | "government" | "abroad" | "consumer";

export function requiresSlaAdvisorReview(customerType: SlaCustomerType | ""): boolean {
  return customerType !== "" && customerType !== "none";
}

export const SLA_INITIAL_ROLE: SlaRole | null = null;

export function hasChosenSlaRole(role: SlaRole | null): role is SlaRole {
  return role !== null;
}

export type SlaIntakeStep = (typeof SLA_INTAKE_STEPS)[number]["id"];

export function nextSlaIntakeStep(current: SlaIntakeStep): SlaIntakeStep | null {
  const index = SLA_INTAKE_STEPS.findIndex((step) => step.id === current);
  return SLA_INTAKE_STEPS[index + 1]?.id ?? null;
}

export function previousSlaIntakeStep(current: SlaIntakeStep): SlaIntakeStep | null {
  const index = SLA_INTAKE_STEPS.findIndex((step) => step.id === current);
  return index > 0 ? SLA_INTAKE_STEPS[index - 1]?.id ?? null : null;
}
