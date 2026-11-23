export type EnvProps = {
  readonly [name: string]: string | undefined;
};

export function envText(env: EnvProps, name: string): string | null {
  const value = env[name];
  if (typeof value !== "string" || value.length === 0) return null;
  return value;
}

export function siteOrigin(env: EnvProps): string | null {
  const configured = envText(env, "NEXT_PUBLIC_SITE_URL");
  if (!configured) return null;
  const url = URL.parse(configured);
  if (!url) return null;
  const local = url.hostname === "127.0.0.1" || url.hostname === "localhost";
  if (url.protocol !== "https:" && !(local && url.protocol === "http:")) return null;
  if (url.username || url.password || url.search || url.hash || url.pathname !== "/") return null;
  return url.origin;
}
