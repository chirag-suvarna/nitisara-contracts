import { createHash } from "node:crypto";
import type { CollectionPageInfo } from "@/lib/contracts/records";

export const DEFAULT_PAGE_SIZE = 25;
export const MAX_PAGE_SIZE = 100;

export type CursorPoint = { sortValue: string; id: string };
export type PageInfo = CollectionPageInfo;
export type PageRequest = { limit: number; cursor: CursorPoint | null };
export type PageRequestResult =
  | { ok: true; page: PageRequest }
  | { ok: false; error: "invalid_limit" | "invalid_cursor" };

type CursorPayload = { v: 1; scope: string; sort: string; id: string };

export const ownerContractsScope = (userId: string) => `contracts:owner:${userId}`;
export const advisorContractsScope = "contracts:advisor-queue:v1";
export const ownerTemplatesScope = (userId: string) => `templates:owner:${userId}`;
export const adminUsersScope = "admin:users:v1";
export const ownerPaymentsScope = (userId: string) => `payments:owner:${userId}:paid:v1`;

function scopeHash(scope: string): string {
  return createHash("sha256").update("nitisara-page-v1\0").update(scope).digest("hex");
}

function readCursor(value: string, scope: string): CursorPoint | null {
  if (!/^[A-Za-z0-9_-]{1,512}$/u.test(value)) return null;
  try {
    const bytes = Buffer.from(value, "base64url");
    if (bytes.toString("base64url") !== value) return null;
    const parsed: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const record = parsed as Record<string, unknown>;
    if (Object.keys(record).length !== 4 || record.v !== 1 || record.scope !== scopeHash(scope)) return null;
    if (typeof record.sort !== "string" || record.sort.length > 80 || /[\u0000-\u001f\u007f]/u.test(record.sort)) return null;
    if (typeof record.id !== "string" || !/^[A-Za-z0-9-]{1,80}$/u.test(record.id)) return null;
    return { sortValue: record.sort, id: record.id };
  } catch {
    return null;
  }
}

export function encodePageCursor(point: CursorPoint, scope: string): string {
  const payload: CursorPayload = { v: 1, scope: scopeHash(scope), sort: point.sortValue, id: point.id };
  return Buffer.from(JSON.stringify(payload)).toString("base64url");
}

export function readPageRequest(params: URLSearchParams, scope: string, maxLimit = MAX_PAGE_SIZE): PageRequestResult {
  const rawLimit = params.get("limit");
  let limit = DEFAULT_PAGE_SIZE;
  if (rawLimit !== null) {
    if (!/^[1-9][0-9]{0,2}$/u.test(rawLimit)) return { ok: false, error: "invalid_limit" };
    limit = Number(rawLimit);
    if (!Number.isSafeInteger(limit) || limit > maxLimit) return { ok: false, error: "invalid_limit" };
  }
  const rawCursor = params.get("cursor");
  if (rawCursor === null) return { ok: true, page: { limit, cursor: null } };
  const cursor = readCursor(rawCursor, scope);
  return cursor
    ? { ok: true, page: { limit, cursor } }
    : { ok: false, error: "invalid_cursor" };
}

export function pageInfo(
  limit: number,
  hasNextPage: boolean,
  lastVisible: CursorPoint | null,
  scope: string,
): PageInfo {
  return {
    hasNextPage,
    nextCursor: hasNextPage && lastVisible ? encodePageCursor(lastVisible, scope) : null,
    limit,
  };
}
