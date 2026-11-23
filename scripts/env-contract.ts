import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { missingEnvExampleNames } from "../src/lib/config/env-contract";

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(?:ts|tsx|js|mjs)$/.test(entry.name) ? [path] : [];
  });
}

export function missingEnvironmentExampleNames(root: string): string[] {
  const files = [...sourceFiles(join(root, "src")), ...sourceFiles(join(root, "scripts"))];
  const sources = files.map((file) => readFileSync(file, "utf8"));
  const example = readFileSync(join(root, ".env.example"), "utf8");
  return missingEnvExampleNames(sources, example);
}
