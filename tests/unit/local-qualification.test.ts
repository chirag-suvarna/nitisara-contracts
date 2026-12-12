import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const root = path.resolve(import.meta.dirname, "../..");

test("local qualification check pins runtime and never prints inherited credential values", () => {
  const output = execFileSync("bash", ["scripts/local-qualification.sh", "--check"], {
    cwd: root,
    env: { ...process.env, MONGODB_URI: "token-for-test", PAYPAL_CLIENT_SECRET: "token-for-test" },
    encoding: "utf8",
    timeout: 20_000,
  });

  assert.match(output, /PASS config: local MongoDB, loopback origin, external provider values disabled/);
  assert.match(output, /PASS runtime: Node 22\./);
  assert.match(output, /Docker services were not started/);
  assert.doesNotMatch(output, /token-for-test|MONGODB_URI=/);
});

test("local qualification passes only an isolated migrator identity to the migration child", async () => {
  const source = await readFile(path.join(root, "scripts/local-qualification.sh"), "utf8");
  assert.match(source, /export MONGODB_DB=nitisara-staging/u);
  assert.match(source, /127\.0\.0\.1:27128\/nitisara-staging\?authSource=nitisara-staging&replicaSet=rs0/u);
  assert.match(source, /staging_app_uri=/u);
  assert.match(source, /STAGING_MONGO_MIGRATOR_URI/u);
  assert.match(source, /env -u MONGODB_URI -u MONGODB_DB[\s\S]*MONGO_MIGRATION_TARGET=local-staging[\s\S]*STAGING_MONGO_MIGRATOR_URI=/u);
  assert.match(source, /STAGING_MONGO_DB=\"\$staging_database\"/u);
  assert.equal((source.match(/pnpm mongo:migrate/gu) ?? []).length, 1);
  assert.doesNotMatch(source, /export MONGO_MIGRATION_TARGET=production/u);
});
