import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";

import { sentryManagementMode, sentrySourceMapUploadEnabled } from "../../src/lib/config/sentry-check";
import { runSentryCli } from "../../scripts/sentry-cli";

test("Sentry checks require project identity and use the API token before the CLI fallback", () => {
  assert.equal(sentryManagementMode("token-for-test", "example-org", "example-project"), "api");
  assert.equal(sentryManagementMode(null, "example-org", "example-project"), "cli");
  assert.equal(sentryManagementMode("token-for-test", null, "example-project"), null);
  assert.equal(sentryManagementMode(null, null, "example-project"), null);
});

test("Sentry source map uploads require a configured managed build and remain optional locally", () => {
  assert.equal(sentrySourceMapUploadEnabled("token-for-test", "example-org", "example-project", null, null), false);
  assert.equal(sentrySourceMapUploadEnabled("token-for-test", "example-org", "example-project", "false", null), false);
  assert.equal(sentrySourceMapUploadEnabled("token-for-test", "example-org", "example-project", null, "1"), true);
  assert.equal(sentrySourceMapUploadEnabled("token-for-test", "example-org", "example-project", "true", null), true);
  assert.equal(sentrySourceMapUploadEnabled(null, "example-org", "example-project", "true", null), false);
  assert.equal(sentrySourceMapUploadEnabled("token-for-test", null, "example-project", "true", null), false);
});

test("Sentry CLI runner supports an npm-style Windows command shim", async () => {
  const directory = mkdtempSync(join(tmpdir(), "contractgenerate-sentry-cli-"));
  const previousPath = process.env.PATH;
  try {
    const windows = process.platform === "win32";
    const executable = join(directory, windows ? "sentry.cmd" : "sentry");
    writeFileSync(executable, windows ? "@echo off\r\necho %*\r\n" : "#!/bin/sh\nprintf '%s\\n' \"$@\"\n");
    if (!windows) chmodSync(executable, 0o700);
    const path = `${directory}${delimiter}${previousPath ?? ""}`;
    process.env.PATH = path;
    const env = { ...process.env, PATH: path };
    const result = await runSentryCli(["project", "view", "example-org/example-project"], env);

    assert.ok(!result.error);
    assert.equal(result.status, 0, result.stderr ?? "Sentry shim did not exit successfully");
    assert.match(result.stdout ?? "", /example-org\/example-project/);
  } finally {
    if (previousPath === undefined) delete process.env.PATH;
    else process.env.PATH = previousPath;
    rmSync(directory, { recursive: true, force: true });
  }
});

test("Sentry CLI runner terminates a hung command at its timeout", async () => {
  const directory = mkdtempSync(join(tmpdir(), "contractgenerate-sentry-timeout-"));
  const previousPath = process.env.PATH;
  try {
    const windows = process.platform === "win32";
    const executable = join(directory, windows ? "sentry.cmd" : "sentry");
    writeFileSync(join(directory, "wait.cjs"), "setTimeout(() => process.exit(0), 1000);\n");
    writeFileSync(executable, windows ? "@echo off\r\nnode \"%~dp0wait.cjs\"\r\n" : "#!/bin/sh\nnode \"$(dirname \"$0\")/wait.cjs\"\n");
    if (!windows) chmodSync(executable, 0o700);
    const path = `${directory}${delimiter}${previousPath ?? ""}`;
    process.env.PATH = path;
    const env = { ...process.env, PATH: path };
    const result = await runSentryCli(["project", "view", "example-org/example-project"], env, 150);

    assert.equal(
      result.error && "code" in result.error ? result.error.code : undefined,
      "ETIMEDOUT",
      `unexpected status ${result.status}`,
    );
  } finally {
    if (previousPath === undefined) delete process.env.PATH;
    else process.env.PATH = previousPath;
    rmSync(directory, { recursive: true, force: true });
  }
});

test("Sentry CLI runner forcefully stops a child that ignores SIGTERM", async () => {
  const directory = mkdtempSync(join(tmpdir(), "contractgenerate-sentry-force-timeout-"));
  const previousPath = process.env.PATH;
  try {
    const windows = process.platform === "win32";
    const executable = join(directory, windows ? "sentry.cmd" : "sentry");
    const readyFile = join(directory, "handler-ready");
    writeFileSync(join(directory, "wait.cjs"), [
      'const fs = require("node:fs");',
      'process.on("SIGTERM", () => {});',
      'fs.writeFileSync(process.env.SENTRY_READY_FILE, "ready");',
      "setInterval(() => {}, 1000);",
    ].join("\n"));
    writeFileSync(executable, windows
      ? "@echo off\r\nnode \"%~dp0wait.cjs\"\r\n"
      : "#!/bin/sh\nexec node \"$(dirname \"$0\")/wait.cjs\"\n");
    if (!windows) chmodSync(executable, 0o700);
    const path = `${directory}${delimiter}${previousPath ?? ""}`;
    process.env.PATH = path;
    const env = { ...process.env, PATH: path, SENTRY_READY_FILE: readyFile };
    const started = Date.now();
    const resultPromise = runSentryCli(["project", "view", "example-org/example-project"], env, 1_500);
    const readyDeadline = started + 1_200;
    while (!existsSync(readyFile) && Date.now() < readyDeadline) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.equal(existsSync(readyFile), true, "child did not install its SIGTERM handler before the timeout");
    const result = await resultPromise;

    assert.equal(result.error?.code, "ETIMEDOUT");
    if (!windows) assert.equal(result.signal, "SIGKILL");
    assert.ok(Date.now() - started < 3_000);
  } finally {
    if (previousPath === undefined) delete process.env.PATH;
    else process.env.PATH = previousPath;
    rmSync(directory, { recursive: true, force: true });
  }
});

test("Sentry CLI runner uses taskkill to stop a Windows process tree", async () => {
  const directory = mkdtempSync(join(tmpdir(), "contractgenerate-sentry-win-tree-"));
  const previousPath = process.env.PATH;
  const argsFile = join(directory, "taskkill-args");
  try {
    const sentry = join(directory, process.platform === "win32" ? "sentry.cmd" : "sentry");
    const taskkill = join(directory, process.platform === "win32" ? "taskkill.cmd" : "taskkill");
    writeFileSync(join(directory, "wait.cjs"), "setInterval(() => {}, 1000);\n");
    writeFileSync(sentry, process.platform === "win32"
      ? "@echo off\r\nnode \"%~dp0wait.cjs\"\r\n"
      : "#!/bin/sh\nexec node \"$(dirname \"$0\")/wait.cjs\"\n");
    writeFileSync(taskkill, process.platform === "win32"
      ? "@echo off\r\n>\"%SENTRY_TASKKILL_ARGS%\" echo %*\r\n"
      : "#!/bin/sh\nprintf '%s\\n' \"$@\" > \"$SENTRY_TASKKILL_ARGS\"\n");
    if (process.platform !== "win32") {
      chmodSync(sentry, 0o700);
      chmodSync(taskkill, 0o700);
    }
    const path = `${directory}${delimiter}${previousPath ?? ""}`;
    process.env.PATH = path;
    const result = await runSentryCli(
      ["project", "view", "example-org/example-project"],
      { ...process.env, PATH: path, SENTRY_TASKKILL_ARGS: argsFile },
      200,
      "win32",
    );

    assert.equal(result.error?.code, "ETIMEDOUT");
    const taskkillArgs = await import("node:fs/promises").then(({ readFile }) => readFile(argsFile, "utf8"));
    assert.match(taskkillArgs, /\/pid\s+\d+/u);
    assert.match(taskkillArgs, /\/t/u);
    assert.match(taskkillArgs, /\/f/u);
  } finally {
    if (previousPath === undefined) delete process.env.PATH;
    else process.env.PATH = previousPath;
    rmSync(directory, { recursive: true, force: true });
  }
});

test("Sentry CLI runner caps captured output and stops a noisy child", async () => {
  const directory = mkdtempSync(join(tmpdir(), "contractgenerate-sentry-output-cap-"));
  const previousPath = process.env.PATH;
  try {
    const windows = process.platform === "win32";
    const executable = join(directory, windows ? "sentry.cmd" : "sentry");
    writeFileSync(executable, windows
      ? "@echo off\r\nnode \"%~dp0output.cjs\"\r\n"
      : "#!/bin/sh\nexec node \"$(dirname \"$0\")/output.cjs\"\n");
    if (!windows) chmodSync(executable, 0o700);
    const path = `${directory}${delimiter}${previousPath ?? ""}`;
    process.env.PATH = path;
    const env = { ...process.env, PATH: path };
    for (const stream of ["stdout", "stderr"] as const) {
      writeFileSync(join(directory, "output.cjs"), `process.${stream}.write("x".repeat(1100000));\n`);
      const result = await runSentryCli(["project", "view", "example-org/example-project"], env);

      assert.equal(result.error?.code, "ENOBUFS");
      assert.ok(Buffer.byteLength(result[stream]) <= 1_048_576);
    }
  } finally {
    if (previousPath === undefined) delete process.env.PATH;
    else process.env.PATH = previousPath;
    rmSync(directory, { recursive: true, force: true });
  }
});

test("Sentry CLI runner returns spawn errors without exposing command environment", async () => {
  const directory = mkdtempSync(join(tmpdir(), "contractgenerate-sentry-spawn-error-"));
  const previousPath = process.env.PATH;
  try {
    process.env.PATH = directory;
    const result = await runSentryCli(
      ["project", "view", "example-org/example-project"],
      { ...process.env, PATH: directory },
      500,
    );

    assert.equal(result.error?.code, "ENOENT");
    assert.equal(result.status, null);
    assert.equal(result.stdout, "");
    assert.equal(result.stderr, "");
  } finally {
    if (previousPath === undefined) delete process.env.PATH;
    else process.env.PATH = previousPath;
    rmSync(directory, { recursive: true, force: true });
  }
});
