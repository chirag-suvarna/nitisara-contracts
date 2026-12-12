const admin = db.getSiblingDB("admin");
const authResult = admin.auth(process.env.MONGO_INITDB_ROOT_USERNAME, process.env.MONGO_INITDB_ROOT_PASSWORD);
const authenticated = authResult === 1 || authResult === true || (authResult && authResult.ok === 1);
if (!authenticated) quit(1);
const ping = admin.runCommand({ ping: 1 });
quit(ping.ok === 1 ? 0 : 1);
