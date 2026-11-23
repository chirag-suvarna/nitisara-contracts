export type OAuthProvider = "google" | "azure" | "apple";

export function oauthOptions(provider: OAuthProvider, redirectTo: string) {
  return { redirectTo, ...(provider === "azure" ? { scopes: "email" } : {}) };
}
