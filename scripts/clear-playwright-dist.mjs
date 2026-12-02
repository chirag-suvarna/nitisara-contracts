import { rm } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const nextDistDir = process.env.NEXT_DIST_DIR;
if (typeof nextDistDir !== "string" || nextDistDir.length === 0) {
  throw new Error("NEXT_DIST_DIR is required for Playwright startup.");
}

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outputDir = resolve(projectRoot, nextDistDir);
const relativeOutputDir = relative(projectRoot, outputDir);
if (
  relativeOutputDir.length === 0 ||
  relativeOutputDir === ".." ||
  relativeOutputDir.startsWith(`..${sep}`) ||
  isAbsolute(relativeOutputDir)
) {
  throw new Error("Playwright output must stay inside the project directory.");
}

await rm(outputDir, { recursive: true, force: true });
