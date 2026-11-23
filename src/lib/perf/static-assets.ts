export const STATIC_JS_TOTAL_LIMIT = 2 * 1024 * 1024;
export const STATIC_JS_FILE_LIMIT = 750 * 1024;

export type StaticJsFile = { path: string; bytes: number };

export type StaticJsReport = {
  count: number;
  totalBytes: number;
  largest: StaticJsFile | null;
  exceeded: string[];
};

export function staticJsReport(files: readonly StaticJsFile[]): StaticJsReport {
  let totalBytes = 0;
  let largest: StaticJsFile | null = null;
  for (const file of files) {
    totalBytes += file.bytes;
    if (!largest || file.bytes > largest.bytes) largest = file;
  }
  const exceeded: string[] = [];
  if (files.length === 0) exceeded.push("no JavaScript assets found");
  if (totalBytes > STATIC_JS_TOTAL_LIMIT) exceeded.push("total JavaScript exceeds 2 MiB");
  if (largest && largest.bytes > STATIC_JS_FILE_LIMIT) exceeded.push(`${largest.path} exceeds 750 KiB`);
  return { count: files.length, totalBytes, largest, exceeded };
}
