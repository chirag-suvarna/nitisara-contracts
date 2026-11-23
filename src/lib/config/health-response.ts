export function isHealthResponse(value: unknown, expectedService: string | null): boolean {
  return expectedService !== null
    && value !== null
    && typeof value === "object"
    && !Array.isArray(value)
    && "ok" in value
    && "service" in value
    && value.ok === true
    && value.service === expectedService;
}
