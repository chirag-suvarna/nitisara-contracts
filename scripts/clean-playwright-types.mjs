import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import playwrightDistDirectory from "./playwright-dist.cjs";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export { playwrightDistDirectory };

export async function cleanPlaywrightTypeIncludes(
  configPath = resolve(projectRoot, "tsconfig.json"),
  distPrefix = process.env.NEXT_DIST_DIR,
) {
  const outputDirs = [playwrightDistDirectory(distPrefix, "e2e"), playwrightDistDirectory(distPrefix, "visual")];
  const config = JSON.parse(await readFile(configPath, "utf8"));
  if (!Array.isArray(config.include)) return;
  const include = config.include.filter((entry) => typeof entry !== "string"
    || !outputDirs.some((directory) => entry.startsWith(`${directory}/`)));
  if (include.length !== config.include.length) {
    config.include = include;
    await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`, "utf8");
  }
}

export default async function playwrightGlobalTeardown() {
  await cleanPlaywrightTypeIncludes();
}
