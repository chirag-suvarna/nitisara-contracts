import type { ChildProcess, SpawnOptions } from "node:child_process";
import { createRequire } from "node:module";

const { spawn: crossSpawn } = createRequire(import.meta.url)("cross-spawn") as {
  spawn(command: string, args: string[], options: SpawnOptions): ChildProcess;
};

const MAX_BUFFER = 1_048_576;
const TERMINATION_GRACE_MS = 500;

export type SentryCliResult = {
  error: NodeJS.ErrnoException | null;
  status: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
};

function codedError(code: string, message: string): NodeJS.ErrnoException {
  return Object.assign(new Error(message), { code });
}

function appendBounded(current: string, currentBytes: number, chunk: Buffer): [string, number, boolean] {
  const available = MAX_BUFFER - currentBytes;
  const accepted = chunk.subarray(0, Math.max(0, available));
  return [current + accepted.toString("utf8"), currentBytes + accepted.length, chunk.length > accepted.length];
}

export function runSentryCli(
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
  timeout = 20_000,
  platform: NodeJS.Platform = process.platform,
): Promise<SentryCliResult> {
  const deadline = Number.isFinite(timeout) ? Math.max(0, timeout) : 20_000;
  const grace = Math.min(TERMINATION_GRACE_MS, Math.floor(deadline / 4));

  return new Promise((resolve) => {
    const child = crossSpawn("sentry", args, {
      env,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    let stdout = "";
    let stderr = "";
    let stdoutBytes = 0;
    let stderrBytes = 0;
    let failure: NodeJS.ErrnoException | null = null;
    let terminationStarted = false;
    let termTimer: NodeJS.Timeout | undefined;
    let killTimer: NodeJS.Timeout | undefined;
    let taskkillTimer: NodeJS.Timeout | undefined;

    const forceKillDirectChild = () => {
      try {
        child.kill("SIGKILL");
      } catch {
        // Preserve the original timeout or output-limit failure.
      }
      child.stdout?.destroy();
      child.stderr?.destroy();
    };

    const forceKillProcessTree = () => {
      if (platform !== "win32" || child.pid === undefined) {
        forceKillDirectChild();
        return;
      }

      // Start taskkill before terminating cmd.exe so descendants cannot outlive the shim and hold its pipes open.
      const treeKiller = crossSpawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], {
        env,
        stdio: "ignore",
        windowsHide: true,
      });
      const treeKillFinished = () => {
        if (taskkillTimer) clearTimeout(taskkillTimer);
        forceKillDirectChild();
      };
      treeKiller.once("error", treeKillFinished);
      treeKiller.once("close", treeKillFinished);
      taskkillTimer = setTimeout(forceKillDirectChild, TERMINATION_GRACE_MS);
    };

    const terminate = (error: NodeJS.ErrnoException, terminationGrace = grace) => {
      if (terminationStarted) return;
      terminationStarted = true;
      failure = error;
      if (platform === "win32") {
        forceKillProcessTree();
        return;
      }

      try {
        child.kill("SIGTERM");
      } catch {
        // The child may have exited while the timeout or output event was queued.
      }
      killTimer = setTimeout(forceKillProcessTree, terminationGrace);
    };

    termTimer = setTimeout(() => {
      terminate(codedError("ETIMEDOUT", "Sentry CLI command timed out"));
    }, Math.max(0, deadline - grace));

    child.stdout?.on("data", (chunk: Buffer) => {
      const [next, bytes, overflow] = appendBounded(stdout, stdoutBytes, chunk);
      stdout = next;
      stdoutBytes = bytes;
      if (overflow) {
        terminate(codedError("ENOBUFS", "Sentry CLI output exceeded the capture limit"), Math.min(grace, 100));
      }
    });
    child.stderr?.on("data", (chunk: Buffer) => {
      const [next, bytes, overflow] = appendBounded(stderr, stderrBytes, chunk);
      stderr = next;
      stderrBytes = bytes;
      if (overflow) {
        terminate(codedError("ENOBUFS", "Sentry CLI output exceeded the capture limit"), Math.min(grace, 100));
      }
    });
    child.once("error", (error: NodeJS.ErrnoException) => {
      failure = error;
    });
    child.once("close", (status, signal) => {
      if (termTimer) clearTimeout(termTimer);
      if (killTimer) clearTimeout(killTimer);
      if (taskkillTimer) clearTimeout(taskkillTimer);
      resolve({
        error: failure,
        status: failure ? null : status,
        signal,
        stdout,
        stderr,
      });
    });
  });
}
