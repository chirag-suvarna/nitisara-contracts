import { timingSafeEqual } from "node:crypto";

export type ReadinessAccessInput = {
  configuredToken: string | undefined;
  suppliedToken: string | null;
};

/** Protects the expensive readiness probe; browser-origin checks alone are not authorization. */
export function readinessAccessAllowed(input: ReadinessAccessInput): boolean {
  const expected = input.configuredToken;
  const supplied = input.suppliedToken;
  if (!expected || !supplied) return false;

  const expectedBytes = Buffer.from(expected, "utf8");
  const suppliedBytes = Buffer.from(supplied, "utf8");
  if (expectedBytes.length < 32 || suppliedBytes.length !== expectedBytes.length) return false;
  return timingSafeEqual(expectedBytes, suppliedBytes);
}
