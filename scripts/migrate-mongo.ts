import { MongoClient } from "mongodb";

import { mongoMigrationOptions } from "@/lib/mongo/options";
import { applyMongoSchemaMigration, MONGO_SCHEMA_VERSION } from "@/lib/mongo/schema";
import { resolveMongoMigrationTarget } from "./mongo-migration-target";
import { MongoTargetVerificationError, verifyMongoTargetIdentity } from "./mongo-target-verification";

async function main(): Promise<void> {
  let target: ReturnType<typeof resolveMongoMigrationTarget>;
  try {
    target = resolveMongoMigrationTarget(process.env);
  } catch (error) {
    const reason = error instanceof Error ? error.message : "mongo_migration_target_invalid";
    console.error(`Mongo schema migration refused (${reason}); credentials and target URI were not printed.`);
    process.exitCode = 1;
    return;
  }

  const client = new MongoClient(target.uri, mongoMigrationOptions());
  try {
    await client.connect();
    await verifyMongoTargetIdentity(client, target.identity);
    const result = await applyMongoSchemaMigration(client.db(target.database));
    console.log(`Mongo schema version ${MONGO_SCHEMA_VERSION}: ${result}.`);
  } catch (error) {
    if (error instanceof MongoTargetVerificationError) {
      console.error(`Mongo schema migration refused (${error.code}); credentials and topology were not printed.`);
      process.exitCode = 1;
      return;
    }
    const name = error instanceof Error ? error.name : "UnknownError";
    console.error(`Mongo schema migration failed (${name}); inspect database DDL state before retrying.`);
    process.exitCode = 1;
  } finally {
    await client.close();
  }
}

void main();
