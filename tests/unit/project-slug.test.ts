import assert from "node:assert/strict";
import test from "node:test";

import { integrationPlan } from "../../src/lib/config/server-props";
import {
  DEFAULT_PROJECT_SLUG,
  cronMonitorSlug,
  projectSlug,
  projectSlugLabel,
  rateLimitPrefix,
} from "../../src/lib/config/slug";
import { cronMonitor } from "../../src/lib/cron/monitor";
import { prepareGraphql, runGraphql, SERVICE_VERSION } from "../../src/lib/graphql/schema";

test("an empty slug is the code default", () => {
  assert.equal(projectSlug(null), DEFAULT_PROJECT_SLUG);
  assert.equal(projectSlug(undefined), DEFAULT_PROJECT_SLUG);
  assert.equal(projectSlug(""), DEFAULT_PROJECT_SLUG);
  assert.equal(projectSlug(DEFAULT_PROJECT_SLUG), DEFAULT_PROJECT_SLUG);
  assert.equal(projectSlugLabel(""), "ContractGenerate");
  assert.equal(projectSlugLabel("nitisara"), "Nitisara");
  assert.equal(rateLimitPrefix(DEFAULT_PROJECT_SLUG), "contractgenerate:ratelimit");
  assert.equal(cronMonitorSlug(DEFAULT_PROJECT_SLUG), "contractgenerate-cron");
});

test("a custom slug drives the prefix, monitor, plan, and graphql name", async () => {
  const slug = "status-app";
  assert.equal(projectSlug(slug), slug);
  assert.equal(projectSlugLabel(slug), "Status App");
  assert.equal(projectSlugLabel("nitisara-prod"), "Nitisara Production");
  assert.equal(projectSlugLabel("contractgenerate-prod"), "ContractGenerate Production");
  assert.equal(rateLimitPrefix(slug), "status-app:ratelimit");
  const monitor = cronMonitor(slug);
  assert.equal(monitor.slug, "status-app-cron");
  assert.equal(monitor.schedule.type, "crontab");
  assert.equal(monitor.schedule.value, "0 0 * * *");
  assert.equal(monitor.checkinMargin, 5);
  assert.equal(monitor.maxRuntime, 1);
  assert.equal(monitor.timezone, "UTC");
  assert.equal(integrationPlan({ PROJECT_SLUG: slug }).slug, slug);

  const prepared = prepareGraphql({ query: "{ service { name version } }" });
  assert.ok(prepared);
  const result = await runGraphql(prepared, slug);
  assert.equal(result.errors, undefined);
  const data = result.data as { service: { name: string; version: string } } | null;
  assert.equal(data?.service.name, slug);
  assert.equal(data?.service.version, SERVICE_VERSION);
});
