import type { NextRequest } from "next/server";

import { coreRuntimeReadiness, optionalIntegrationConfiguration } from "@/lib/config/production-readiness";
import { supabasePublicProps } from "@/lib/config/public-props";
import { runtimeIsReady, runtimeReadinessGates, type ProductReleaseProbe } from "@/lib/config/runtime-readiness";
import { createReadinessHandler, type ReadinessEvaluation } from "@/lib/http/readiness-handler";
import { r2BucketName, r2ClientProps, redisRestProps, supabaseAdminProps } from "@/lib/config/server-props";
import { projectSlug } from "@/lib/config/slug";
import { probePdfWorkerInitialization } from "@/lib/contracts/pdf-worker";
import { parseProductRelease, readActiveProductReleasePointer } from "@/lib/contracts/product-release";
import { getMongoDb } from "@/lib/mongo/client";
import {
  MONGO_REQUIRED_INDEXES,
  mongoIndexesAreCompatible,
  mongoSchemaVersionIsCurrent,
} from "@/lib/mongo/schema";
import { MONGO_API_QUERY_MAX_TIME_MS } from "@/lib/mongo/options";
import type { Db, Document } from "mongodb";

export const dynamic = "force-dynamic";

async function productReleaseProbe(db: Db): Promise<ProductReleaseProbe> {
  const rawPointer = await db.collection<{ _id: string } & Document>("productSettings")
    .findOne({ _id: "active-product-release" }, { maxTimeMS: MONGO_API_QUERY_MAX_TIME_MS });
  if (!rawPointer) return "active_pointer_missing";
  const pointer = readActiveProductReleasePointer(rawPointer);
  if (!pointer) return "active_pointer_invalid";
  const rawRelease = await db.collection<{ _id: string } & Document>("productReleases")
    .findOne({ _id: pointer.releaseId }, { maxTimeMS: MONGO_API_QUERY_MAX_TIME_MS });
  if (!rawRelease) return "release_target_missing";
  const raw = rawRelease as Record<string, unknown>;
  // `signed_off` stored in Mongo is not proof of approval. This codebase has no
  // approved verifier or trusted key set, so such a record remains unverified.
  if (raw.status === "signed_off") return "release_signature_unverified";
  const release = parseProductRelease(rawRelease);
  if (!release || release.sourceDigest !== pointer.sourceDigest) return "release_invalid";
  if (release.status === "draft") return "release_unsigned_draft";
  return "release_invalid";
}

async function readinessIndexesAreCurrent(db: Db): Promise<boolean> {
  const collections = [...new Set(MONGO_REQUIRED_INDEXES.map(({ collection }) => collection))];
  const snapshots = await Promise.all(collections.map(async (name) => [
    name,
    await db.collection(name).listIndexes({ maxTimeMS: MONGO_API_QUERY_MAX_TIME_MS }).toArray(),
  ] as const));
  return mongoIndexesAreCompatible(Object.fromEntries(snapshots));
}

async function databaseChecks(): Promise<{
  database: boolean;
  schema: boolean;
  indexes: boolean;
  productRelease: ProductReleaseProbe;
}> {
  const unavailable = {
    database: false,
    schema: false,
    indexes: false,
    productRelease: "database_unavailable" as const,
  };
  try {
    const db = await getMongoDb();
    if (!db) return unavailable;
    const [ping, migration, indexes, productRelease] = await Promise.allSettled([
      db.command({ ping: 1, maxTimeMS: MONGO_API_QUERY_MAX_TIME_MS }),
      db.collection<{ _id: number }>("schemaMigrations").findOne({}, {
        sort: { _id: -1 },
        maxTimeMS: MONGO_API_QUERY_MAX_TIME_MS,
      }),
      readinessIndexesAreCurrent(db),
      productReleaseProbe(db),
    ] as const);
    return {
      database: ping.status === "fulfilled" && ping.value.ok === 1,
      schema: migration.status === "fulfilled" && mongoSchemaVersionIsCurrent(migration.value?._id),
      indexes: indexes.status === "fulfilled" && indexes.value,
      productRelease: productRelease.status === "fulfilled" ? productRelease.value : "release_invalid",
    };
  } catch {
    return unavailable;
  }
}

async function evaluateReadiness(signal: AbortSignal): Promise<ReadinessEvaluation> {
  const service = projectSlug(process.env.PROJECT_SLUG);
  if (!service) {
    return { status: 503, body: { ok: false, ready: false, error: "unavailable" } };
  }

  const config = coreRuntimeReadiness(process.env);
  const [database, pdfWorker] = await Promise.all([
    databaseChecks(),
    probePdfWorkerInitialization(5_000, undefined, signal),
  ]);
  const checks = {
    configuration: config.ready,
    ...database,
    authentication: supabasePublicProps(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    ) !== null && supabaseAdminProps(process.env) !== null,
    productRelease: false,
    storageConfiguration: r2ClientProps(process.env) !== null && r2BucketName(process.env) !== null,
    apiConfiguration: redisRestProps(process.env) !== null,
    pdfWorker,
  };
  const ready = runtimeIsReady(checks);
  const gates = runtimeReadinessGates(checks, {
    configurationValid: config.ready,
    productRelease: database.productRelease,
  });
  const missingConfiguration = config.groups.flatMap(({ service: name, missing }) =>
    missing.map((variable) => ({ service: name, variable })));

  return {
    status: ready ? 200 : 503,
    body: {
      ok: ready,
      ready,
      service,
      checks,
      gates,
      configuration: {
        missing: missingConfiguration,
        invalid: config.invalid,
        optionalIntegrations: optionalIntegrationConfiguration(process.env),
      },
    },
  };
}

const readinessHandler = createReadinessHandler({
  configuredToken: () => process.env.NITISARA_READINESS_TOKEN,
  evaluate: evaluateReadiness,
});

export async function GET(request: NextRequest) {
  return readinessHandler(request);
}
