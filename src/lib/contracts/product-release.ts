import { createHash } from "node:crypto";

import type { ContractTemplate, Plan, Promo } from "./types";
import { readTemplateContent } from "./input";
import { isCalendarDate } from "./dates";
import { isSlaRulePack, type SlaRulePack } from "./sla-intake/engine";

export type ProductReleasePayload = {
  packVersion: string;
  status: "draft" | "signed_off";
  signedOffBy: string | null;
  sourceFiles: Readonly<Record<string, string>>;
  catalog: readonly ContractTemplate[];
  plans: readonly Plan[];
  promos: readonly Promo[];
  slaRulePack: SlaRulePack;
  slaDraftTemplate: string;
};

export type ProductRelease = ProductReleasePayload & {
  _id: string;
  sourceDigest: string;
};

export type ActiveProductReleasePointer = {
  _id: "active-product-release";
  releaseId: string;
  sourceDigest: string;
};

function record(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return null;
  if (Object.getOwnPropertyNames(value).some((key) => ["__proto__", "constructor", "prototype"].includes(key))) return null;
  return value as Record<string, unknown>;
}

function validTemplate(value: unknown): value is ContractTemplate {
  const item = record(value);
  if (!item || typeof item.id !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.id)) return false;
  if (Object.keys(item).some((key) => !["id", "name", "cat", "desc", "pages", "mins", "uses", "tag", "added",
    "color", "bg", "extra", "extraPh", "amt", "pa", "pb", "intro", "clauses", "fields"].includes(key))) return false;
  for (const key of ["name", "cat", "desc", "color", "bg", "extra", "extraPh", "amt", "pa", "pb", "intro"] as const) {
    if (typeof item[key] !== "string") return false;
  }
  const [name, cat, desc, color, bg, extra, extraPh, amt, pa, pb, intro] =
    [item.name, item.cat, item.desc, item.color, item.bg, item.extra, item.extraPh, item.amt, item.pa, item.pb, item.intro] as string[];
  if (name.length > 500 || cat.length > 80 || desc.length > 4000
    || color.length > 20 || !/^#[a-f0-9]{6}$/i.test(color)
    || bg.length > 20 || !/^#[a-f0-9]{6}$/i.test(bg)
    || [extra, extraPh, amt, pa, pb, intro].some((text) => text.length > 4000)
    || typeof item.pages !== "number" || !Number.isInteger(item.pages) || item.pages < 0 || item.pages > 100
    || typeof item.mins !== "number" || !Number.isInteger(item.mins) || item.mins < 0 || item.mins > 600
    || typeof item.uses !== "number" || !Number.isInteger(item.uses) || item.uses < 0 || item.uses > 1_000_000_000
    || !Array.isArray(item.clauses) || item.clauses.length > 80
    || item.clauses.some((clause) => typeof clause !== "string" || clause.length > 4000)) return false;
  if (item.tag !== undefined && (typeof item.tag !== "string" || item.tag.length > 80)) return false;
  if (item.added !== undefined && (typeof item.added !== "number" || !Number.isFinite(item.added))) return false;
  if (!readTemplateContent({ name, intro, clauses: item.clauses as string[] }, { fields: item.fields })) return false;
  return true;
}

function validPlan(value: unknown): value is Plan {
  const item = record(value);
  return Boolean(item && Object.keys(item).every((key) => ["key", "name", "price", "period", "limit", "desc", "builtin", "tag", "tagColor", "features"].includes(key))
    && typeof item.key === "string" && /^[a-z0-9][a-z0-9_-]{0,39}$/.test(item.key)
    && typeof item.name === "string" && item.name.length > 0 && item.name.length <= 120
    && typeof item.price === "number" && Number.isSafeInteger(item.price) && item.price >= 0 && item.price <= 100_000_000
    && typeof item.period === "string" && item.period.length <= 40
    && typeof item.limit === "string" && item.limit.length <= 500
    && typeof item.desc === "string" && item.desc.length <= 4000
    && typeof item.builtin === "boolean" && typeof item.tag === "string" && item.tag.length <= 80
    && typeof item.tagColor === "string" && /^[a-z-]{1,20}$/.test(item.tagColor)
    && Array.isArray(item.features) && item.features.length <= 24
    && item.features.every((feature) => typeof feature === "string" && feature.length <= 500));
}

function validPromo(value: unknown): value is Promo {
  const item = record(value);
  const validDate = (input: unknown) => typeof input === "string" && (input === "" || isCalendarDate(input));
  return Boolean(item && Object.keys(item).every((key) => ["code", "type", "value", "desc", "active", "uses", "startsAt", "expiresAt", "scope", "scopePlans", "maxUses"].includes(key))
    && typeof item.code === "string" && /^[A-Z0-9][A-Z0-9_-]{0,39}$/.test(item.code)
    && (item.type === "percent" || item.type === "flat") && typeof item.value === "number"
    && Number.isFinite(item.value) && item.value > 0 && item.value <= (item.type === "percent" ? 100 : 100_000_000)
    && typeof item.desc === "string" && item.desc.length <= 4000 && typeof item.active === "boolean"
    && typeof item.uses === "number" && Number.isInteger(item.uses) && item.uses >= 0 && item.uses <= 1_000_000_000
    && validDate(item.startsAt) && validDate(item.expiresAt) && ["all", "include", "exclude"].includes(String(item.scope))
    && Array.isArray(item.scopePlans) && item.scopePlans.length <= 20
    && item.scopePlans.every((key) => typeof key === "string" && /^[a-z0-9][a-z0-9_-]{0,39}$/.test(key))
    && typeof item.maxUses === "number" && Number.isInteger(item.maxUses) && item.maxUses >= 0 && item.maxUses <= 1_000_000_000);
}

export function productReleaseDigest(payload: ProductReleasePayload): string {
  const canonical = {
    packVersion: payload.packVersion,
    status: payload.status,
    signedOffBy: payload.signedOffBy,
    sourceFiles: payload.sourceFiles,
    catalog: payload.catalog,
    plans: payload.plans,
    promos: payload.promos,
    slaRulePack: payload.slaRulePack,
    slaDraftTemplate: payload.slaDraftTemplate,
  };
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

export function parseProductRelease(value: unknown): ProductRelease | null {
  const item = record(value);
  if (!item || Object.keys(item).some((key) => !["_id", "sourceDigest", "packVersion", "status", "signedOffBy", "sourceFiles", "catalog", "plans", "promos", "slaRulePack", "slaDraftTemplate"].includes(key))
    || typeof item._id !== "string" || typeof item.packVersion !== "string"
    || (item.status !== "draft" && item.status !== "signed_off")
    || !(item.signedOffBy === null || typeof item.signedOffBy === "string" && item.signedOffBy.trim().length > 0 && item.signedOffBy.length <= 160)
    || typeof item.sourceDigest !== "string" || !/^[a-f0-9]{64}$/.test(item.sourceDigest)
    || !record(item.sourceFiles) || !Array.isArray(item.catalog) || item.catalog.length !== 1
    || !item.catalog.every(validTemplate) || !Array.isArray(item.plans) || item.plans.length < 3 || item.plans.length > 20
    || !item.plans.every(validPlan) || new Set(item.plans.map((plan) => plan.key)).size !== item.plans.length
    || !Array.isArray(item.promos) || item.promos.length > 200 || !item.promos.every(validPromo)
    || !isSlaRulePack(item.slaRulePack) || item.slaRulePack.pack_version !== item.packVersion
    || typeof item.slaDraftTemplate !== "string" || item.slaDraftTemplate.length < 100
    || item.slaDraftTemplate.length > 100_000) return null;

  const sourceFiles = item.sourceFiles as Record<string, unknown>;
  if (Object.entries(sourceFiles).length > 200
    || (item.status === "signed_off" && Object.keys(sourceFiles).length === 0)
    || Object.entries(sourceFiles).some(([name, hash]) => !/^[a-zA-Z0-9_./-]{1,200}$/.test(name)
    || name.startsWith("/") || name.split("/").includes("..") || typeof hash !== "string" || !/^[a-f0-9]{64}$/.test(hash))) return null;

  const payload: ProductReleasePayload = {
    packVersion: item.packVersion,
    status: item.status,
    signedOffBy: item.signedOffBy,
    sourceFiles: sourceFiles as Record<string, string>,
    catalog: item.catalog,
    plans: item.plans,
    promos: item.promos,
    slaRulePack: item.slaRulePack,
    slaDraftTemplate: item.slaDraftTemplate,
  };
  const expectedId = `${payload.packVersion}-${productReleaseDigest(payload).slice(0, 16)}`;
  if (item._id !== expectedId || item.sourceDigest !== productReleaseDigest(payload)
    || (payload.status === "signed_off") !== Boolean(payload.signedOffBy)) return null;

  return { _id: item._id, sourceDigest: item.sourceDigest, ...payload };
}

export function readActiveProductReleasePointer(value: unknown): ActiveProductReleasePointer | null {
  const item = record(value);
  if (!item || item._id !== "active-product-release" || typeof item.releaseId !== "string"
    || typeof item.sourceDigest !== "string" || !/^[a-f0-9]{64}$/.test(item.sourceDigest)) return null;
  return { _id: "active-product-release", releaseId: item.releaseId, sourceDigest: item.sourceDigest };
}
