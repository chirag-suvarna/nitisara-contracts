export function sentryManagementMode(
  token: string | null,
  organization: string | null,
  project: string | null,
): "api" | "cli" | null {
  if (!organization || !project) return null;
  return token === null ? "cli" : "api";
}

export function sentryCliProjectStatus(
  projectName: unknown,
  expectedName: string,
): { ok: boolean; detail: string } {
  if (typeof projectName !== "string") {
    return { ok: false, detail: "authenticated CLI did not return the configured project" };
  }
  const ok = projectName === expectedName;
  return {
    ok,
    detail: ok
      ? "authenticated CLI verified project and display name"
      : "project is reachable but its display name does not match PROJECT_SLUG",
  };
}

export async function runSentryBeforeProviderChecks<T>(
  checkSentry: () => Promise<T>,
  providerChecks: readonly (() => Promise<T>)[],
): Promise<T[]> {
  const sentry = await checkSentry();
  return [...await Promise.all(providerChecks.map((check) => check())), sentry];
}
