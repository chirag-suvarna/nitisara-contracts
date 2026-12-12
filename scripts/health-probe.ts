const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

type HealthFetcher = (input: string | URL, init?: RequestInit) => Promise<Response>;

function isLoopback(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}

function canonicalHostPair(left: string, right: string): boolean {
  return left === right || left === `www.${right}` || right === `www.${left}`;
}

function safeHealthRedirect(source: URL, location: string): URL | null {
  let target: URL;
  try {
    target = new URL(location, source);
  } catch {
    return null;
  }

  const localHttp = source.protocol === "http:" && isLoopback(source.hostname);
  const allowedHost = localHttp
    ? source.hostname === target.hostname
    : canonicalHostPair(source.hostname, target.hostname);
  if ((source.protocol !== "https:" && !localHttp)
    || target.protocol !== source.protocol
    || target.port !== source.port
    || !allowedHost
    || target.username !== ""
    || target.password !== ""
    || target.pathname !== "/api/health"
    || target.search !== ""
    || target.hash !== "") {
    return null;
  }
  return target;
}

export async function fetchHealthResponse(url: string, fetcher: HealthFetcher = fetch): Promise<Response | null> {
  let source: URL;
  try {
    source = new URL(url);
  } catch {
    return null;
  }
  const localHttp = source.protocol === "http:" && isLoopback(source.hostname);
  if ((source.protocol !== "https:" && !localHttp)
    || source.username !== ""
    || source.password !== ""
    || source.pathname !== "/api/health"
    || source.search !== ""
    || source.hash !== "") {
    return null;
  }

  const request = async (target: URL): Promise<Response> => fetcher(target, {
    cache: "no-store",
    redirect: "manual",
    signal: AbortSignal.timeout(10_000),
  });

  try {
    const response = await request(source);
    if (!REDIRECT_STATUSES.has(response.status)) return response;
    const location = response.headers.get("location");
    if (!location) return null;
    const target = safeHealthRedirect(source, location);
    if (!target) return null;
    const redirected = await request(target);
    return REDIRECT_STATUSES.has(redirected.status) ? null : redirected;
  } catch {
    return null;
  }
}
