function playwrightDistDirectory(distPrefix, suite) {
  const suffix = suite === "e2e" ? "e2e" : suite === "visual" ? "visual" : null;
  if (!suffix) throw new Error("unsupported_playwright_suite");
  const prefix = typeof distPrefix === "string" && distPrefix.length > 0
    ? distPrefix.replace(/[\\/]+$/, "")
    : null;
  return prefix ? `${prefix}-${suffix}` : `.next-playwright-${suffix}`;
}

module.exports = playwrightDistDirectory;
