import * as Sentry from "@sentry/nextjs";
import { NextResponse } from "next/server";

import { sandboxProviders } from "@/lib/billing/config";
import { sweepPrepaidOrders } from "@/lib/billing/prepaid-settlement";
import { sentryNodeOptions } from "@/lib/config/server-props";
import { projectSlug } from "@/lib/config/slug";
import { isCronAuthorized } from "@/lib/cron/authorize";
import { cronMonitor } from "@/lib/cron/monitor";
import { sweepAccountDeletions } from "@/lib/mongo/account-deletion";
import { sweepContractOperations } from "@/lib/mongo/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function handle(request: Request) {
  if (!(await isCronAuthorized(request, "/api/cron"))) {
    return NextResponse.json(
      { error: "unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const slug = projectSlug(process.env.PROJECT_SLUG);
  if (!slug) {
    return NextResponse.json(
      { error: "unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const run = async () => {
    const recoverContracts = async () => (await sweepContractOperations()).ok;
    const cleanup = await Promise.allSettled([
      sweepPrepaidOrders(sandboxProviders(process.env), new Date()), sweepAccountDeletions(), recoverContracts(),
    ]);
    if (cleanup.some((result) => result.status === "rejected" || !result.value)) {
      throw new Error("maintenance_unavailable");
    }
  };
  try {
    if (sentryNodeOptions(process.env)) {
      const monitor = cronMonitor(slug);
      await Sentry.withMonitor(monitor.slug, run, {
        schedule: monitor.schedule,
        checkinMargin: monitor.checkinMargin,
        maxRuntime: monitor.maxRuntime,
        timezone: monitor.timezone,
      });
    } else {
      await run();
    }
  } catch {
    return NextResponse.json(
      { error: "maintenance_unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}

export const GET = handle;
export const POST = handle;
