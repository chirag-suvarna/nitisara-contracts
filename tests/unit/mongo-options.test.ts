import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

import { BSON, BSONRegExp, Double, Int32, Long, MongoClient } from "mongodb";
import type { Collection, Document } from "mongodb";

import { mongoMigrationOptions, mongoPoolOptions } from "../../src/lib/mongo/options";

const { maybeAddIdToDocuments } = createRequire(import.meta.url)("mongodb/lib/utils") as {
  maybeAddIdToDocuments(collection: Collection<Document>, document: Document, options: { forceServerObjectId?: boolean }): Document;
};

test("the pool matches a single serverless instance", () => {
  assert.deepEqual(mongoPoolOptions(), {
    maxPoolSize: 5,
    minPoolSize: 0,
    maxIdleTimeMS: 20_000,
    serverSelectionTimeoutMS: 5_000,
    connectTimeoutMS: 10_000,
    socketTimeoutMS: 20_000,
  });
});

test("Mongo migration keeps BSON numeric types when copying documents", () => {
  const source = BSON.serialize({ long: Long.fromNumber(42), double: new Double(42) });
  const decoded = BSON.deserialize(source, mongoMigrationOptions());
  const copied = BSON.deserialize(BSON.serialize(decoded), mongoMigrationOptions());

  assert.equal(copied.long._bsontype, "Long");
  assert.equal(copied.double._bsontype, "Double");
  for (const n of [new Int32(1), Long.fromNumber(1)]) {
    const countResult = BSON.deserialize(BSON.serialize({ n }), mongoMigrationOptions());
    assert.equal(Number(countResult.n), 1);
  }
});

test("Mongo migration options preserve BSON regex flags", () => {
  const options = mongoMigrationOptions();
  const serialized = BSON.serialize({ pattern: new BSONRegExp("a b", "x") });
  const decoded = BSON.deserialize(serialized, options);
  const copied = BSON.deserialize(BSON.serialize(decoded), options);

  assert.equal(options.bsonRegExp, true);
  assert.ok(copied.pattern instanceof BSONRegExp);
  assert.equal(copied.pattern.pattern, "a b");
  assert.equal(copied.pattern.options, "x");
});

test("the installed MongoDB insert preparation preserves null _id with the migration insert option", async () => {
  const client = new MongoClient("mongodb://localhost:27017", mongoMigrationOptions());
  try {
    const collection = client.db("migration_test").collection("items");
    const document: Document = { _id: null, value: "kept" };
    maybeAddIdToDocuments(collection, document, { forceServerObjectId: true });
    assert.deepEqual(document, { _id: null, value: "kept" });
  } finally {
    await client.close();
  }
});

test("Mongo migration forces primary reads over a secondary preference in the URI", async () => {
  const client = new MongoClient("mongodb://example.invalid/?readPreference=secondaryPreferred", mongoMigrationOptions());
  try {
    assert.equal(client.options.readPreference.mode, "primary");
    assert.equal(client.options.socketTimeoutMS, 30 * 60 * 1_000);
    assert.equal(client.options.writeConcern.w, "majority");
    assert.equal(client.options.writeConcern.wtimeout, 10 * 60 * 1_000);
  } finally {
    await client.close();
  }
});
