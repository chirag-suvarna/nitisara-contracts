import { timingSafeEqual } from "node:crypto";

export function bearerValue(authorization: string | null): string {
  if (!authorization) return "";
  return authorization.slice(0, 7).toLowerCase() === "bearer " ? authorization.slice(7) : "";
}

export function secretsMatch(provided: string, expected: string): boolean {
  const left = Buffer.from(provided);
  const right = Buffer.from(expected);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}
