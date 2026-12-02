export type OAuthProvider = "google" | "azure" | "apple";

export function oauthOptions(provider: OAuthProvider, redirectTo: string) {
  return { redirectTo, ...(provider === "azure" ? { scopes: "email" } : {}) };
}

export function providerRedirect(response: { type: string; ok: boolean; status: number; contentType: string | null }): boolean {
  if (response.type === "opaqueredirect" || (response.status >= 300 && response.status < 400)) return true;
  return response.ok && !response.contentType?.includes("json");
}
