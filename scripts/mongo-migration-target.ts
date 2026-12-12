import {
  localStagingMongoTargetExpectation,
  type MongoTargetExpectation,
} from "./mongo-target-verification";

const STAGING_DATABASE = "nitisara-staging";
const STAGING_HOST = "127.0.0.1";
const STAGING_PORT = "27128";
const MIGRATOR_USERNAME = "nitisara_staging_migrator";

export type MongoMigrationTarget = {
  uri: string;
  database: typeof STAGING_DATABASE;
  target: "local-staging";
  identity: MongoTargetExpectation;
};

function localStagingMigratorUri(uriValue: string): boolean {
  try {
    const uri = new URL(uriValue);
    const queryNames = [...uri.searchParams.keys()].sort();
    return uri.protocol === "mongodb:"
      && uri.hostname === STAGING_HOST
      && uri.port === STAGING_PORT
      && uri.pathname === `/${STAGING_DATABASE}`
      && decodeURIComponent(uri.username) === MIGRATOR_USERNAME
      && /^[a-f0-9]{64}$/u.test(decodeURIComponent(uri.password))
      && queryNames.length === 2
      && queryNames[0] === "authSource"
      && queryNames[1] === "replicaSet"
      && uri.searchParams.get("authSource") === STAGING_DATABASE
      && uri.searchParams.get("replicaSet") === "rs0"
      && uri.hash === "";
  } catch {
    return false;
  }
}

/** Resolve only the repository's loopback staging migrator. Production is intentionally unsupported. */
export function resolveMongoMigrationTarget(environment: NodeJS.ProcessEnv | Record<string, string | undefined>): MongoMigrationTarget {
  const selected = environment.MONGO_MIGRATION_TARGET;
  if (!selected) throw new Error("mongo_migration_target_required");
  if (selected === "production") throw new Error("mongo_migration_production_disabled");
  if (selected !== "local-staging") throw new Error("mongo_migration_target_unknown");

  if (environment.MONGODB_URI !== undefined || environment.MONGODB_DB !== undefined) {
    throw new Error("mongo_migration_runtime_target_conflict");
  }

  const uri = environment.STAGING_MONGO_MIGRATOR_URI;
  const database = environment.STAGING_MONGO_DB;
  if (!uri) throw new Error("mongo_migration_staging_migrator_uri_required");
  if (!database) throw new Error("mongo_migration_staging_database_required");
  if (database !== STAGING_DATABASE || !localStagingMigratorUri(uri)) {
    throw new Error("mongo_migration_target_identity_invalid");
  }

  return {
    uri,
    database: STAGING_DATABASE,
    target: "local-staging",
    identity: localStagingMongoTargetExpectation(MIGRATOR_USERNAME),
  };
}
