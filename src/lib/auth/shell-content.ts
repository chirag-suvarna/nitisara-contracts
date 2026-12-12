export type ShellContentSession = { id: string; email: string; recentLogin: boolean } | null | "unavailable";

/** Anonymous and unavailable sessions only need public catalogue data. */
export function loadShellProductContent<TPublic, TAccount>(
  session: ShellContentSession,
  loadPublic: () => Promise<TPublic>,
  loadAccount: () => Promise<TAccount>,
): Promise<TPublic | TAccount> {
  return session && session !== "unavailable" ? loadAccount() : loadPublic();
}
