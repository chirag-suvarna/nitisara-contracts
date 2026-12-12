import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { lstat, mkdir, open, readFile, rmdir, stat, unlink } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export type StagingCredentials = {
  rootPassword: string;
  appPassword: string;
  migratorPassword: string;
  keyFile: string;
  readinessToken: string;
};

const rootUser = "nitisara_staging_root";
const appUser = "nitisara_staging_app";
const migratorUser = "nitisara_staging_migrator";
const database = "nitisara-staging";
const host = "127.0.0.1";
const port = "27128";

export function stagingMongoUri(username: string, password: string): string {
  return `mongodb://${encodeURIComponent(username)}:${encodeURIComponent(password)}@${host}:${port}/${database}?authSource=${database}&replicaSet=rs0`;
}

export function createStagingCredentials(): StagingCredentials {
  return {
    rootPassword: randomBytes(32).toString("hex"),
    appPassword: randomBytes(32).toString("hex"),
    migratorPassword: randomBytes(32).toString("hex"),
    keyFile: randomBytes(756).toString("base64"),
    readinessToken: randomBytes(32).toString("base64url"),
  };
}

export function renderStagingEnvironment(credentials: StagingCredentials): string {
  return [
    `STAGING_MONGO_DB=${database}`,
    `STAGING_MONGO_ROOT_USER=${rootUser}`,
    `STAGING_MONGO_ROOT_PASSWORD=${credentials.rootPassword}`,
    `STAGING_MONGO_APP_USER=${appUser}`,
    `STAGING_MONGO_APP_PASSWORD=${credentials.appPassword}`,
    `STAGING_MONGO_MIGRATOR_USER=${migratorUser}`,
    `STAGING_MONGO_MIGRATOR_PASSWORD=${credentials.migratorPassword}`,
    `STAGING_MONGO_APP_URI="${stagingMongoUri(appUser, credentials.appPassword)}"`,
    `STAGING_MONGO_MIGRATOR_URI="${stagingMongoUri(migratorUser, credentials.migratorPassword)}"`,
    `STAGING_READINESS_TOKEN=${credentials.readinessToken}`,
    "",
  ].join("\n");
}

export function parseStagingEnvironment(contents: string): Record<string, string> | null {
  const values: Record<string, string> = Object.create(null) as Record<string, string>;
  for (const line of contents.split(/\r?\n/u)) {
    if (!line || line.startsWith("#")) continue;
    const separator = line.indexOf("=");
    if (separator < 1) return null;
    const key = line.slice(0, separator);
    const rawValue = line.slice(separator + 1);
    if (!/^[A-Z][A-Z0-9_]*$/u.test(key) || Object.hasOwn(values, key)
      || (rawValue.includes('"') && !(rawValue.startsWith('"') && rawValue.endsWith('"')))) return null;
    values[key] = rawValue.startsWith('"') && rawValue.endsWith('"')
      ? rawValue.slice(1, -1)
      : rawValue;
  }
  return values;
}

function validMongoUri(value: string | undefined, username: string, password: string): boolean {
  if (!value) return false;
  try {
    const uri = new URL(value);
    return uri.protocol === "mongodb:" && uri.hostname === host && uri.port === port
      && uri.pathname === `/${database}` && decodeURIComponent(uri.username) === username
      && decodeURIComponent(uri.password) === password
      && uri.searchParams.get("authSource") === database && uri.searchParams.get("replicaSet") === "rs0";
  } catch {
    return false;
  }
}

export function validateStagingConfiguration(
  environment: Record<string, string>,
  keyFile: string,
): string[] {
  const invalid: string[] = [];
  const expected = {
    STAGING_MONGO_DB: database,
    STAGING_MONGO_ROOT_USER: rootUser,
    STAGING_MONGO_APP_USER: appUser,
    STAGING_MONGO_MIGRATOR_USER: migratorUser,
  };
  const allowedNames = new Set([
    ...Object.keys(expected),
    "STAGING_MONGO_ROOT_PASSWORD",
    "STAGING_MONGO_APP_PASSWORD",
    "STAGING_MONGO_MIGRATOR_PASSWORD",
    "STAGING_MONGO_APP_URI",
    "STAGING_MONGO_MIGRATOR_URI",
    "STAGING_READINESS_TOKEN",
  ]);
  for (const name of Object.keys(environment)) {
    if (!allowedNames.has(name)) invalid.push(name);
  }
  for (const [name, value] of Object.entries(expected)) {
    if (environment[name] !== value) invalid.push(name);
  }
  for (const name of ["STAGING_MONGO_ROOT_PASSWORD", "STAGING_MONGO_APP_PASSWORD", "STAGING_MONGO_MIGRATOR_PASSWORD"]) {
    if (!/^[a-f0-9]{64}$/u.test(environment[name] ?? "")) invalid.push(name);
  }
  if (!validMongoUri(environment.STAGING_MONGO_APP_URI, appUser, environment.STAGING_MONGO_APP_PASSWORD ?? "")) {
    invalid.push("STAGING_MONGO_APP_URI");
  }
  if (!validMongoUri(environment.STAGING_MONGO_MIGRATOR_URI, migratorUser, environment.STAGING_MONGO_MIGRATOR_PASSWORD ?? "")) {
    invalid.push("STAGING_MONGO_MIGRATOR_URI");
  }
  const readinessToken = environment.STAGING_READINESS_TOKEN ?? "";
  if (!/^[A-Za-z0-9_-]{43}$/u.test(readinessToken)
    || Buffer.from(readinessToken, "base64url").length !== 32
    || Buffer.from(readinessToken, "base64url").toString("base64url") !== readinessToken) {
    invalid.push("STAGING_READINESS_TOKEN");
  }
  if (!/^[A-Za-z0-9+/]{100,}={0,2}$/u.test(keyFile) || Buffer.from(keyFile, "base64").length < 64) {
    invalid.push("mongo-keyfile");
  }
  return [...new Set(invalid)];
}

export function privateStagingFilesIgnored(root: string, files: readonly string[]): boolean {
  try {
    for (const file of files) execFileSync("git", ["check-ignore", "-q", file], { cwd: root, stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

async function writeNewFile(filePath: string, contents: string, mode: number): Promise<void> {
  const handle = await open(filePath, "wx", mode);
  try {
    await handle.writeFile(contents, "utf8");
    await handle.sync();
  } finally {
    await handle.close();
  }
}

export async function initializeStagingConfiguration(root: string): Promise<void> {
  const directory = path.join(root, ".staging");
  const envPath = path.join(directory, "staging.env");
  const keyPath = path.join(directory, "mongo-keyfile");
  const backupPath = path.join(directory, "backups");
  let createdDirectory = false;
  const written: string[] = [];
  try {
    await mkdir(directory, { mode: 0o700 });
    createdDirectory = true;
    await mkdir(backupPath, { mode: 0o700 });
    const credentials = createStagingCredentials();
    await writeNewFile(envPath, renderStagingEnvironment(credentials), 0o600);
    written.push(envPath);
    await writeNewFile(keyPath, credentials.keyFile, 0o600);
    written.push(keyPath);
    process.stdout.write("PASS local staging credentials created with restricted file permissions; values were not displayed\n");
  } catch (error) {
    for (const filePath of written) {
      await unlink(filePath).catch(() => undefined);
    }
    if (createdDirectory) {
      await rmdir(backupPath).catch(() => undefined);
      await rmdir(directory).catch(() => undefined);
    }
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      throw new Error(".staging already exists; refusing to overwrite or adopt existing local files");
    }
    throw error;
  }
}

export async function checkStagingConfiguration(root: string): Promise<void> {
  const directory = path.join(root, ".staging");
  const envPath = path.join(directory, "staging.env");
  const keyPath = path.join(directory, "mongo-keyfile");
  const [envStat, keyStat, directoryStat, envLink, keyLink, directoryLink, envText, keyText] = await Promise.all([
    stat(envPath), stat(keyPath), stat(directory), lstat(envPath), lstat(keyPath), lstat(directory),
    readFile(envPath, "utf8"), readFile(keyPath, "utf8"),
  ]);
  const owner = typeof process.getuid === "function" ? process.getuid() : directoryStat.uid;
  if (envLink.isSymbolicLink() || keyLink.isSymbolicLink() || directoryLink.isSymbolicLink()
    || !envLink.isFile() || !keyLink.isFile() || !directoryLink.isDirectory()
    || envStat.uid !== owner || keyStat.uid !== owner || directoryStat.uid !== owner
    || envStat.nlink !== 1 || keyStat.nlink !== 1
    || (directoryStat.mode & 0o077) !== 0 || (envStat.mode & 0o077) !== 0 || (keyStat.mode & 0o077) !== 0) {
    throw new Error("local staging directory or secret file permissions are too broad");
  }
  const environment = parseStagingEnvironment(envText);
  if (!environment) throw new Error("local staging environment file structure is invalid");
  const invalid = validateStagingConfiguration(environment, keyText);
  if (invalid.length) throw new Error(`local staging configuration is invalid: ${invalid.join(", ")}`);
  process.stdout.write("PASS local staging configuration: isolated loopback target, expected database, and key names only\n");
}

async function main(): Promise<void> {
  const command = process.argv[2];
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  if (command === "init") await initializeStagingConfiguration(root);
  else if (command === "check") {
    let failed = false;
    try {
      await checkStagingConfiguration(root);
    } catch (error) {
      const message = error instanceof Error ? error.message : "local staging configuration is invalid";
      process.stderr.write(`FAIL local staging configuration: ${message}\n`);
      failed = true;
    }

    const privatePaths = [".env.local", ".staging/staging.env", ".staging/mongo-keyfile", ".staging/providers.env", ".staging/r2-write.env"];
    if (!privateStagingFilesIgnored(root, privatePaths)) {
      process.stderr.write("FAIL staging secret protection: one or more private staging paths are not Git-ignored\n");
      failed = true;
    } else {
      process.stdout.write("PASS staging secret protection: private staging paths are Git-ignored\n");
    }

    const { inspectStagingProviderIsolation } = await import("./staging-integration-config");
    const isolation = await inspectStagingProviderIsolation(root);
    process.stdout.write(`${isolation.ok ? "PASS" : "BLOCKED"} staging provider isolation: ${isolation.reason}\n`);
    if (!isolation.ok) failed = true;

    if (failed) process.exitCode = 1;
  }
  else {
    process.stderr.write("Usage: pnpm staging:init | pnpm staging:check\n");
    process.exitCode = 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : "unknown error";
    process.stderr.write(`FAIL staging configuration: ${message}\n`);
    process.exitCode = 1;
  });
}
