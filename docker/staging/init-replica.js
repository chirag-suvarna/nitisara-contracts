const admin = db.getSiblingDB("admin");
const authResult = admin.auth(process.env.STAGING_MONGO_ROOT_USER, process.env.STAGING_MONGO_ROOT_PASSWORD);
const authenticated = authResult === 1 || authResult === true || (authResult && authResult.ok === 1);
if (!authenticated) {
  throw new Error("staging_replica_authentication_failed");
}

const initial = admin.runCommand({ hello: 1 });
if (initial.setName && initial.setName !== "rs0") {
  throw new Error("staging_replica_set_identity_mismatch");
}
if (!initial.setName) {
  const result = admin.runCommand({
    replSetInitiate: { _id: "rs0", members: [{ _id: 0, host: "127.0.0.1:27128" }] },
  });
  if (result.ok !== 1) throw new Error("staging_replica_initialization_failed");
}

for (let attempt = 0; attempt < 60; attempt += 1) {
  const hello = admin.runCommand({ hello: 1 });
  if (hello.setName === "rs0" && hello.isWritablePrimary === true) {
    print("PASS MongoDB staging replica set is primary and authenticated");
    quit(0);
  }
  sleep(500);
}
throw new Error("staging_replica_primary_timeout");
