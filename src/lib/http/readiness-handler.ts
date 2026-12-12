import { readinessAccessAllowed } from "./readiness-access";

export type ReadinessEvaluation = {
  status: 200 | 503;
  body: unknown;
};

export type ReadinessHandlerDependencies = {
  configuredToken: () => string | undefined;
  evaluate: (signal: AbortSignal) => Promise<ReadinessEvaluation>;
};

export type ReadinessHandlerOptions = {
  maxWaiters?: number;
  evaluationTimeoutMs?: number;
  callerTimeoutMs?: number;
};

export const READINESS_MAX_WAITERS_PER_PROCESS = 8;
export const READINESS_EVALUATION_DEADLINE_MS = 7_500;
export const READINESS_CALLER_DEADLINE_MS = 9_000;

const NO_STORE = { "Cache-Control": "no-store" } as const;
const RETRY_HEADERS = { ...NO_STORE, "Retry-After": "5" } as const;

type SharedOutcome =
  | { kind: "evaluation"; value: ReadinessEvaluation }
  | { kind: "shared-timeout" }
  | { kind: "failure" };

type CallerOutcome = SharedOutcome | { kind: "caller-timeout" } | { kind: "caller-aborted" };
type Subscriber = (outcome: SharedOutcome) => void;

type ActiveEvaluation = {
  controller: AbortController;
  subscribers: Set<Subscriber>;
  outcome: SharedOutcome | null;
  timedOut: boolean;
  finished: boolean;
  deadline: ReturnType<typeof setTimeout>;
};

function unauthorizedResponse(): Response {
  return Response.json({ error: "not_found" }, { status: 404, headers: NO_STORE });
}

function unavailableResponse(headers: HeadersInit = NO_STORE): Response {
  return Response.json({ ok: false, ready: false, error: "unavailable" }, { status: 503, headers });
}

function overloadedResponse(): Response {
  return unavailableResponse(RETRY_HEADERS);
}

function validateOptions(options: ReadinessHandlerOptions): Required<ReadinessHandlerOptions> {
  const result = {
    maxWaiters: options.maxWaiters ?? READINESS_MAX_WAITERS_PER_PROCESS,
    evaluationTimeoutMs: options.evaluationTimeoutMs ?? READINESS_EVALUATION_DEADLINE_MS,
    callerTimeoutMs: options.callerTimeoutMs ?? READINESS_CALLER_DEADLINE_MS,
  };
  if (!Number.isSafeInteger(result.maxWaiters) || result.maxWaiters < 1 || result.maxWaiters > 64) {
    throw new RangeError("invalid_readiness_waiter_limit");
  }
  if (!Number.isSafeInteger(result.evaluationTimeoutMs) || result.evaluationTimeoutMs < 100 || result.evaluationTimeoutMs > 60_000) {
    throw new RangeError("invalid_readiness_evaluation_deadline");
  }
  if (!Number.isSafeInteger(result.callerTimeoutMs) || result.callerTimeoutMs < 100 || result.callerTimeoutMs > 60_000) {
    throw new RangeError("invalid_readiness_caller_deadline");
  }
  return result;
}

function notifySubscribers(entry: ActiveEvaluation, outcome: SharedOutcome): void {
  entry.outcome = outcome;
  for (const subscriber of [...entry.subscribers]) subscriber(outcome);
}

/**
 * Caps admitted callers and shares one bounded-response evaluation in this process.
 * Timed-out underlying work stays attached to the active slot until it actually settles.
 */
export function createReadinessHandler(
  dependencies: ReadinessHandlerDependencies,
  options: ReadinessHandlerOptions = {},
): (request: Request) => Promise<Response> {
  const limits = validateOptions(options);
  let activeEvaluation: ActiveEvaluation | null = null;
  let activeWaiters = 0;

  const finishEvaluation = (entry: ActiveEvaluation, outcome: SharedOutcome): void => {
    if (entry.finished) return;
    entry.finished = true;
    clearTimeout(entry.deadline);
    if (!entry.timedOut) notifySubscribers(entry, outcome);
    if (activeEvaluation === entry) activeEvaluation = null;
  };

  const expireEvaluation = (entry: ActiveEvaluation): void => {
    if (entry.finished || entry.timedOut) return;
    entry.timedOut = true;
    try {
      entry.controller.abort();
    } catch {
      // Abort listeners are best effort; the active slot remains held until evaluate settles.
    }
    notifySubscribers(entry, { kind: "shared-timeout" });
  };

  const startEvaluation = (): ActiveEvaluation => {
    const entry = {
      controller: new AbortController(),
      subscribers: new Set<Subscriber>(),
      outcome: null,
      timedOut: false,
      finished: false,
      deadline: undefined as unknown as ReturnType<typeof setTimeout>,
    } satisfies ActiveEvaluation;
    activeEvaluation = entry;
    entry.deadline = setTimeout(() => expireEvaluation(entry), limits.evaluationTimeoutMs);

    const work = Promise.resolve().then(() => dependencies.evaluate(entry.controller.signal));
    void work.then(
      (value) => finishEvaluation(entry, { kind: "evaluation", value }),
      () => finishEvaluation(entry, { kind: "failure" }),
    );
    return entry;
  };

  const waitForEvaluation = (entry: ActiveEvaluation, signal: AbortSignal): Promise<CallerOutcome> => new Promise((resolve) => {
    let finished = false;
    let callerDeadline: ReturnType<typeof setTimeout>;

    const finish = (outcome: CallerOutcome): void => {
      if (finished) return;
      finished = true;
      clearTimeout(callerDeadline);
      signal.removeEventListener("abort", onAbort);
      entry.subscribers.delete(onOutcome);
      resolve(outcome);
    };
    const onOutcome: Subscriber = (outcome) => finish(outcome);
    const onAbort = (): void => finish({ kind: "caller-aborted" });

    if (signal.aborted) {
      onAbort();
      return;
    }

    entry.subscribers.add(onOutcome);
    signal.addEventListener("abort", onAbort, { once: true });
    callerDeadline = setTimeout(() => finish({ kind: "caller-timeout" }), limits.callerTimeoutMs);
    if (entry.outcome) onOutcome(entry.outcome);
  });

  return async (request) => {
    let authorized = false;
    try {
      authorized = readinessAccessAllowed({
        configuredToken: dependencies.configuredToken(),
        suppliedToken: request.headers.get("x-readiness-token"),
      });
    } catch {
      return unauthorizedResponse();
    }
    if (!authorized) return unauthorizedResponse();

    if (activeEvaluation?.timedOut || activeWaiters >= limits.maxWaiters) return overloadedResponse();

    activeWaiters += 1;
    try {
      const entry = activeEvaluation ?? startEvaluation();
      const outcome = await waitForEvaluation(entry, request.signal);
      if (outcome.kind === "evaluation") {
        try {
          return Response.json(outcome.value.body, { status: outcome.value.status, headers: NO_STORE });
        } catch {
          return unavailableResponse();
        }
      }
      if (outcome.kind === "shared-timeout" || outcome.kind === "failure") return overloadedResponse();
      return unavailableResponse();
    } finally {
      activeWaiters -= 1;
    }
  };
}
