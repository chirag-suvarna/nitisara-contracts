export type WorkspaceIntent = "done" | "review";

export function restoreWorkspaceIntent(
  intent: unknown,
  access: { isAdvisor: boolean; isAdmin: boolean },
): WorkspaceIntent | null {
  if (intent === "done") return "done";
  if (intent === "review" && access.isAdvisor && !access.isAdmin) return "review";
  return null;
}
