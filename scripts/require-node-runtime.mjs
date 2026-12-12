import path from "node:path";
import { pathToFileURL } from "node:url";

const expectedPackageManager = "pnpm@12.23.0";

export function supportsNodeRuntime(version) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/u.exec(version);
  return Boolean(match
    && Number(match[1]) === 22
    && Number(match[2]) >= 18);
}

export function matchesPackageManager(userAgent, expected) {
  const pin = /^([a-z][a-z0-9-]*)@(\d+\.\d+\.\d+)$/u.exec(expected);
  if (!pin || typeof userAgent !== "string") return false;

  const manager = new RegExp(`(?:^|\\s)${pin[1]}/([^\\s]+)(?=\\s|$)`, "u");
  return manager.exec(userAgent)?.[1] === pin[2];
}

const invokedPath = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : null;
if (invokedPath === import.meta.url) {
  const failures = [];

  if (!supportsNodeRuntime(process.version)) {
    failures.push(`Node.js 22.18.0 or newer on the Node 22 line is required; found ${process.version}.`);
  }

  if (process.env.npm_lifecycle_event
    && !matchesPackageManager(process.env.npm_config_user_agent, expectedPackageManager)) {
    failures.push(`Package lifecycle commands require ${expectedPackageManager}; use the repository-pinned pnpm toolchain.`);
  }

  if (failures.length > 0) {
    process.stderr.write(`${failures.join(" ")} If using mise, set MISE_AUTO_INSTALL=0: MISE_AUTO_INSTALL=0 mise exec node@22.18.0 -- pnpm <command>.\n`);
    process.exitCode = 1;
  }
}
