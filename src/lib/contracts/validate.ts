import type { Promo } from "./types";

export const DOB_ERROR =
  "Please pick your full date of birth — it must be a real date in the past, and you must be 18 or older.";

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const PROMO_CODE = /^[A-Z0-9][A-Z0-9_-]{1,19}$/;

export const PROMO_CODE_ERROR = "Give the code a name — letters and numbers, no spaces.";
export const PROMO_CODE_EXISTS = "That code already exists — pick a different one.";
export const PROMO_VALUE_ERROR = "Enter a value above 0 — up to 90 for percent codes.";
export const PROMO_SCHEDULE_ERROR = "Expiry must be on or after the start date.";
export const PROMO_SCOPE_ERROR = "Pick at least one plan for this code.";
export const PROMO_MAX_USES_ERROR = "Enter a whole number of uses, or leave blank for unlimited.";

export function validateDateOfBirth(
  iso: string,
  today: Date,
): { ok: true; iso: string } | { ok: false; error: string } {
  const match = ISO_DATE.exec(String(iso || ""));
  if (!match) return { ok: false, error: DOB_ERROR };
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const born = new Date(`${match[1]}-${match[2]}-${match[3]}T00:00:00`);
  const real =
    !Number.isNaN(born.getTime()) &&
    born.getFullYear() === year &&
    born.getMonth() + 1 === month &&
    born.getDate() === day;
  if (!real) return { ok: false, error: DOB_ERROR };
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (born.getTime() >= todayStart.getTime()) return { ok: false, error: DOB_ERROR };
  let age = todayStart.getFullYear() - born.getFullYear();
  const monthDiff = todayStart.getMonth() - born.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && todayStart.getDate() < born.getDate())) age -= 1;
  if (age < 18 || age > 120) return { ok: false, error: DOB_ERROR };
  return { ok: true, iso: `${match[1]}-${match[2]}-${match[3]}` };
}

export function validateProfileNames(first: string, last: string): { first: boolean; last: boolean } {
  return { first: first.trim().length > 0, last: last.trim().length > 0 };
}

export type PromoDraftInput = {
  code: string;
  type: string;
  value: string;
  desc?: string;
  startsAt?: string;
  expiresAt?: string;
  scope: string;
  scopePlans?: readonly string[];
  maxUses?: string;
  editing?: { code: string; uses: number; active: boolean } | null;
  existingCodes: readonly string[];
};

export type PromoDraftErrors = {
  code?: string;
  value?: string;
  schedule?: string;
  scope?: string;
  maxUses?: string;
};

function collapsePromoCode(value: string): string {
  let out = "";
  for (const ch of String(value || "").trim().toUpperCase()) {
    if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || ch === "\f") continue;
    out += ch;
  }
  return out;
}

function isoOrBlank(value: string): boolean {
  return value === "" || ISO_DATE.test(value);
}

export function validatePromoDraft(
  input: PromoDraftInput,
): { ok: true; promo: Promo } | { ok: false; errors: PromoDraftErrors } {
  const editing = input.editing ?? null;
  const code = editing ? editing.code : collapsePromoCode(input.code);
  const errors: PromoDraftErrors = {};
  const known = input.existingCodes.some((item) => item === code);
  if (!PROMO_CODE.test(code)) errors.code = PROMO_CODE_ERROR;
  else if (!editing && known) errors.code = PROMO_CODE_EXISTS;

  const rawValue = String(input.value ?? "").trim();
  const value = rawValue === "" ? Number.NaN : Number(rawValue);
  const type = input.type === "flat" ? "flat" : input.type === "percent" ? "percent" : "";
  if (!type || !Number.isSafeInteger(Math.round(value)) || value < 0.5 || (type === "percent" && value > 90)) {
    errors.value = PROMO_VALUE_ERROR;
  }

  const startsAt = String(input.startsAt ?? "");
  const expiresAt = String(input.expiresAt ?? "");
  if (!isoOrBlank(startsAt) || !isoOrBlank(expiresAt) || (startsAt && expiresAt && expiresAt < startsAt)) {
    errors.schedule = PROMO_SCHEDULE_ERROR;
  }

  const scope = input.scope === "include" || input.scope === "exclude" ? input.scope : input.scope === "all" ? "all" : "";
  const scopePlans = scope === "all" ? [] : (input.scopePlans ?? []).slice();
  if (!scope || (scope !== "all" && scopePlans.length === 0)) errors.scope = PROMO_SCOPE_ERROR;

  const maxRaw = String(input.maxUses ?? "").trim();
  const maxUses = maxRaw === "" ? 0 : Number(maxRaw);
  let maxOk = maxRaw === "" || (Number.isSafeInteger(maxUses) && maxUses >= 1);
  if (editing && maxOk && maxUses > 0 && maxUses < editing.uses) maxOk = false;
  if (!maxOk) errors.maxUses = PROMO_MAX_USES_ERROR;

  if (errors.code || errors.value || errors.schedule || errors.scope || errors.maxUses) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    promo: {
      code,
      type,
      value: Math.round(value),
      desc: String(input.desc ?? "").trim(),
      active: editing ? editing.active : true,
      uses: editing ? editing.uses : 0,
      startsAt,
      expiresAt,
      scope,
      scopePlans,
      maxUses: Math.round(maxUses),
    },
  };
}
