/** Use the login method's timestamp. Refreshing a token does not count as a new login. */
export function recentLogin(methods: unknown, now: number): boolean {
  if (!Array.isArray(methods)) return false;
  return methods.some((entry: unknown) => {
    if (!entry || typeof entry !== "object" || !("method" in entry) || !("timestamp" in entry)) return false;
    if (entry.method !== "otp" && entry.method !== "oauth" && entry.method !== "password") return false;
    if (typeof entry.timestamp !== "number" || !Number.isSafeInteger(entry.timestamp)) return false;
    const age = now - entry.timestamp * 1000;
    return age >= 0 && age <= 10 * 60_000;
  });
}
