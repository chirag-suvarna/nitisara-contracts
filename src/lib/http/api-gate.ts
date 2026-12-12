export type ApiSurface = "public" | "inbound" | "internal";

export type ApiCaller = {
  secFetchSite: string | null;
  origin: string | null;
  host: string | null;
  protocol: string | null;
};

function normalizedPath(pathname: string): string | null {
  try {
    const safePath = pathname.replace(/\\/g, "/").replace(/\/{2,}/g, "/");
    const path = new URL(safePath, "http://gate.local").pathname;
    return path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
  } catch {
    return null;
  }
}

function normalizedPathLayers(pathname: string): string[] {
  const first = normalizedPath(pathname);
  if (!first) return [];

  const layers = [first];
  let path = first;
  for (let depth = 0; depth < 8 && path.includes("%"); depth += 1) {
    let decoded: string;
    try {
      decoded = decodeURIComponent(path);
    } catch {
      break;
    }
    const next = normalizedPath(decoded);
    if (!next || next === path) break;
    layers.push(next);
    path = next;
  }
  return layers;
}

function classifyNormalizedPath(path: string): ApiSurface | null {
  path = path.toLowerCase();
  if (path === "/api/health" || path === "/api/v1" || path === "/api/v1/billing/quote") return "public";
  if (path === "/api/cron" || path === "/api/v1/email" || path.startsWith("/api/v1/billing/webhook/")) return "inbound";
  if (path === "/api/graphql" || path.startsWith("/api/v1/")) return "internal";
  if (!path.includes("%") && (path === "/api" || path.startsWith("/api/"))) return "internal";
  return null;
}

/** This classifies the browser-origin gate, not authorization. Public routes answer anyone; inbound routes use their own signatures; handlers enforce their own auth. */
export function classifyApiPath(pathname: string): ApiSurface | null {
  const layers = normalizedPathLayers(pathname);
  const surfaces = layers.map(classifyNormalizedPath);
  if (surfaces.includes("internal")) return "internal";
  for (let index = surfaces.length - 1; index >= 0; index -= 1) {
    if (surfaces[index]) return surfaces[index];
  }

  const unresolved = layers.at(-1);
  return unresolved?.includes("%") ? "internal" : null;
}

export function appCaller(caller: ApiCaller): boolean {
  const site = caller.secFetchSite?.trim().toLowerCase() ?? "";
  if (site === "same-origin") return true;
  if (site === "cross-site") return false;
  if (!caller.origin || !caller.host || !caller.protocol) return false;
  try {
    const origin = new URL(caller.origin);
    const requestOrigin = new URL(`${caller.protocol.toLowerCase()}//${caller.host}`);
    if (origin.pathname !== "/" || origin.username || origin.password || origin.search || origin.hash) return false;
    if (requestOrigin.pathname !== "/" || requestOrigin.username || requestOrigin.password || requestOrigin.search || requestOrigin.hash) return false;
    return origin.origin === requestOrigin.origin;
  } catch {
    return false;
  }
}

export function apiGateDecision(pathname: string, caller: ApiCaller): "allow" | "deny" {
  if (classifyApiPath(pathname) !== "internal") return "allow";
  return appCaller(caller) ? "allow" : "deny";
}

export function isReadinessPath(pathname: string): boolean {
  return normalizedPathLayers(pathname).some((path) => path.toLowerCase() === "/api/ready");
}

/** The readiness endpoint is GET-only; reject Next's automatic HEAD-to-GET behavior before probes. */
export function readinessMethodResponse(pathname: string, method: string): Response | null {
  if (!isReadinessPath(pathname) || method === "GET") return null;
  return new Response(null, { status: 405, headers: { Allow: "GET", "Cache-Control": "no-store" } });
}

/** Readiness uses its own bearer token and must not refresh an unrelated user session. */
export function shouldRefreshSupabaseSession(pathname: string): boolean {
  return !isReadinessPath(pathname);
}
