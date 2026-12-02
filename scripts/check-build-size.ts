import { readdir, stat } from "node:fs/promises";
import path from "node:path";

import { loadEnvConfig } from "@next/env";

import { STATIC_JS_FILE_LIMIT, STATIC_JS_TOTAL_LIMIT, staticJsReport } from "../src/lib/perf/static-assets";

loadEnvConfig(process.cwd());
const root = path.join(process.cwd(), process.env.NEXT_DIST_DIR || ".next", "static");

async function javascriptFiles(directory: string): Promise<{ path: string; bytes: number }[]> {
  const result: { path: string; bytes: number }[] = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) result.push(...await javascriptFiles(absolute));
    else if (entry.isFile() && entry.name.endsWith(".js")) {
      result.push({ path: path.relative(root, absolute).split(path.sep).join("/"), bytes: (await stat(absolute)).size });
    }
  }
  return result;
}

async function main(): Promise<void> {
  try {
    const report = staticJsReport(await javascriptFiles(root));
    const largest = report.largest ? `${report.largest.path} (${report.largest.bytes} bytes)` : "none";
    console.log(`Client JavaScript: ${report.totalBytes} bytes across ${report.count} files; largest ${largest}.`);
    console.log(`Limits: ${STATIC_JS_TOTAL_LIMIT} bytes total, ${STATIC_JS_FILE_LIMIT} bytes per file.`);
    if (report.exceeded.length > 0) {
      console.error(`Build asset budget exceeded: ${report.exceeded.join("; ")}`);
      process.exitCode = 1;
    }
  } catch {
    console.error(`Build asset check failed: ${root} is missing or unreadable.`);
    process.exitCode = 1;
  }
}

void main();
