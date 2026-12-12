const database = db.getSiblingDB(process.env.STAGING_MONGO_DB);
const authResult = database.auth(process.env.STAGING_MONGO_APP_USER, process.env.STAGING_MONGO_APP_PASSWORD);
const authenticated = authResult === 1 || authResult === true || (authResult && authResult.ok === 1);
if (!authenticated) {
  throw new Error("staging_app_user_authentication_failed");
}

const staging = database;
const checksName = "stagingPersistenceChecks";
const checks = staging.getCollection(checksName);
const phase = process.env.STAGING_PROOF_PHASE;
const markerId = "container-restart-proof";
const migration = staging.getCollection("schemaMigrations").findOne({ _id: 3 });
if (!migration || typeof migration.appliedAt !== "string") {
  throw new Error("staging_schema_version_not_persisted");
}

if (phase === "before-restart") {
  if (staging.getCollectionNames().includes(checksName)) {
    if (checks.countDocuments({ _id: { $ne: markerId } }) > 0) {
      throw new Error("staging_proof_collection_contains_unexpected_data");
    }
    checks.drop();
  }
  checks.createIndex({ phase: 1 }, { name: "staging_proof_phase" });
  checks.insertOne({ _id: markerId, phase, schemaAppliedAt: migration.appliedAt, createdAt: new Date() });
  print("PASS app-scoped staging user inserted a synthetic marker after confirming schema v3");
  quit(0);
}

if (phase === "after-restart") {
  const marker = checks.findOne({ _id: markerId });
  if (!marker || marker.phase !== "before-restart" || marker.schemaAppliedAt !== migration.appliedAt) {
    throw new Error("staging_proof_marker_or_migration_state_not_persisted");
  }
  if (!checks.getIndexes().some((index) => index.name === "staging_proof_phase")) {
    throw new Error("staging_proof_index_not_persisted");
  }
  const changed = checks.updateOne({ _id: markerId, phase: "before-restart" }, { $set: { phase: "after-restart" } });
  if (changed.modifiedCount !== 1) throw new Error("staging_proof_update_failed");
  if (checks.findOne({ _id: markerId })?.phase !== "after-restart") throw new Error("staging_proof_read_after_update_failed");
  if (checks.deleteOne({ _id: markerId }).deletedCount !== 1) throw new Error("staging_proof_cleanup_failed");
  checks.drop();
  print("PASS marker, index, and schema v3 state survived service restart; read, update, and delete passed");
  quit(0);
}

throw new Error("staging_proof_phase_invalid");
