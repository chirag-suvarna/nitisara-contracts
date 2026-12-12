const databaseName = process.env.STAGING_MONGO_DB;
if (databaseName !== "nitisara-staging") throw new Error("staging_database_identity_invalid");

const database = db.getSiblingDB(databaseName);

function ensureUser(username, password, roles) {
  if (typeof username !== "string" || typeof password !== "string" || !password) {
    throw new Error("staging_database_user_config_invalid");
  }
  const current = database.getUser(username);
  if (!current) {
    database.createUser({ user: username, pwd: password, roles });
    return;
  }
  const currentRoles = current.roles.map(({ role, db: roleDb }) => `${role}:${roleDb}`).sort();
  const expectedRoles = roles.map(({ role, db: roleDb }) => `${role}:${roleDb}`).sort();
  if (JSON.stringify(currentRoles) !== JSON.stringify(expectedRoles)) {
    throw new Error("staging_database_user_roles_mismatch");
  }
}

ensureUser(process.env.STAGING_MONGO_APP_USER, process.env.STAGING_MONGO_APP_PASSWORD, [
  { role: "readWrite", db: databaseName },
]);
ensureUser(process.env.STAGING_MONGO_MIGRATOR_USER, process.env.STAGING_MONGO_MIGRATOR_PASSWORD, [
  { role: "readWrite", db: databaseName },
  { role: "dbAdmin", db: databaseName },
]);
