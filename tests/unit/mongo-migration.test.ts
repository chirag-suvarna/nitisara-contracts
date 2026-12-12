import assert from "node:assert/strict";
import test from "node:test";

import { BSON, BSONRegExp, Binary, Code, DBRef, Decimal128, Double, Int32, Long, MaxKey, MinKey, MongoClient, ObjectId } from "mongodb";
import type { Document } from "mongodb";

import {
  collectionOptionsForMongoImport,
  copyMongoDocuments,
  indexOptionsForMongoImport,
  MongoMigrationDataError,
  supportsMongoMigrationCollection,
  supportsMongoMigrationCollections,
  supportsMongoMigrationTopology,
} from "../../src/lib/mongo/migration";
import { mongoMigrationOptions } from "../../src/lib/mongo/options";

function rawBsonString(value: string): Buffer {
  const content = Buffer.from(value);
  const encoded = Buffer.alloc(4 + content.length + 1);
  encoded.writeInt32LE(content.length + 1, 0);
  content.copy(encoded, 4);
  return encoded;
}

function rawBsonDocument(element: Buffer): Buffer {
  const length = 4 + element.length + 1;
  const encoded = Buffer.alloc(length);
  encoded.writeInt32LE(length, 0);
  element.copy(encoded, 4);
  return encoded;
}

function rawDbPointerDocument(field = "pointer"): Buffer {
  const payload = Buffer.concat([
    Buffer.from([0x0c]),
    Buffer.from(`${field}\0`),
    rawBsonString("legacy.namespace"),
    Buffer.from(new ObjectId().id),
  ]);
  return rawBsonDocument(payload);
}

async function rejectRawMongoDocument(raw: Buffer, reason: RegExp): Promise<void> {
  let inserted = false;
  const source = {
    find: (_filter: Document, options: { raw?: boolean }) => {
      assert.equal(options.raw, true);
      return { batchSize: () => ({ async *[Symbol.asyncIterator]() { yield raw; } }) };
    },
  };
  const target = {
    async insertMany() { inserted = true; },
    async countDocuments() { return 0; },
  };

  await assert.rejects(copyMongoDocuments(source, target), (error: unknown) => {
    assert.ok(error instanceof MongoMigrationDataError);
    assert.match(error.message, reason);
    return true;
  });
  assert.equal(inserted, false);
}

test("Mongo migration rejects views, time-series, and system collections", () => {
  assert.equal(supportsMongoMigrationCollection({ name: "contracts", type: "collection" }), true);
  for (const collection of [
    { name: "contracts_view", type: "view" },
    { name: "events", type: "timeseries" },
    { name: "system.views", type: "collection" },
    { name: "system.buckets.events", type: "collection" },
    { name: "unknown", type: "future-type" },
  ]) {
    assert.equal(supportsMongoMigrationCollection(collection), false);
  }
});

test("Mongo migration requires a nonempty source inventory but supports empty collections", () => {
  assert.equal(supportsMongoMigrationCollections([]), false);
  assert.equal(supportsMongoMigrationCollections([{ name: "contracts", type: "collection" }]), true);
  assert.equal(supportsMongoMigrationCollections([{ name: "unsupported", type: "view" }]), false);
  assert.equal(supportsMongoMigrationCollections([
    { name: "contracts", type: "collection" },
    { name: "unsupported", type: "view" },
  ]), false);
});

test("Mongo migration rejects mongos topology without losing router-shaped deployments", () => {
  assert.equal(supportsMongoMigrationTopology({}), true);
  assert.equal(supportsMongoMigrationTopology({ msg: "isdbgrid" }), false);
});

test("Mongo import preserves collection options and defers source validation settings until documents are copied", () => {
  const validator = {
    $jsonSchema: {
      required: ["currentField"],
      properties: { currentField: { bsonType: "long" } },
    },
  };
  const collation = { locale: "en", strength: 2 };
  assert.deepEqual(collectionOptionsForMongoImport({
    validator,
    validationLevel: "strict",
    validationAction: "error",
    capped: true,
    size: 1_048_576,
    max: 100,
    collation,
  }), {
    creationOptions: { capped: true, size: 1_048_576, max: 100, collation },
    validationOptions: { validator, validationLevel: "strict", validationAction: "error" },
  });
});

test("Mongo import preserves BSON-wrapped collection settings from migration metadata through command serialization", () => {
  const sourceOptions = BSON.deserialize(BSON.serialize({
    capped: true,
    size: 1_048_576,
    max: 100,
    collation: { locale: "en", strength: 2 },
  }), mongoMigrationOptions());
  const { creationOptions } = collectionOptionsForMongoImport(sourceOptions);
  const createCommand = BSON.deserialize(BSON.serialize({ create: "events", ...creationOptions }), mongoMigrationOptions());

  assert.ok(sourceOptions.size instanceof Int32);
  assert.ok(sourceOptions.max instanceof Int32);
  assert.deepEqual(createCommand.size, sourceOptions.size);
  assert.deepEqual(createCommand.max, sourceOptions.max);
  assert.deepEqual(createCommand.collation, sourceOptions.collation);
});

test("Mongo import leaves absent or invalid validators out of collection options", () => {
  assert.deepEqual(collectionOptionsForMongoImport({}), { creationOptions: {} });
  assert.deepEqual(collectionOptionsForMongoImport({ validator: null }), { creationOptions: {} });
  assert.deepEqual(collectionOptionsForMongoImport({ capped: true, validator: "invalid" }), { creationOptions: { capped: true } });
  assert.deepEqual(collectionOptionsForMongoImport({ validator: { $jsonSchema: {} } }), {
    creationOptions: {},
    validationOptions: { validator: { $jsonSchema: {} } },
  });
});

test("Mongo import preserves source unique, sparse, partial, collated, and hidden secondary indexes", () => {
  const collation = { locale: "en", strength: 2 };
  assert.deepEqual(indexOptionsForMongoImport({
    name: "profiles_email_unique",
    key: { email: 1 },
    ns: "source.profiles",
    v: 2,
    unique: true,
    sparse: true,
    hidden: true,
    collation,
    partialFilterExpression: { email: { $exists: true } },
  }), {
    key: { email: 1 },
    options: {
      unique: true,
      sparse: true,
      hidden: true,
      collation,
      partialFilterExpression: { email: { $exists: true } },
      name: "profiles_email_unique",
    },
  });
});

test("Mongo import defers prepared-unique state to collMod instead of passing an unsupported createIndex option", () => {
  assert.deepEqual(indexOptionsForMongoImport({
    name: "profiles_email_prepared",
    key: { email: 1 },
    ns: "source.profiles",
    v: 2,
    prepareUnique: true,
  }), {
    key: { email: 1 },
    options: { name: "profiles_email_prepared" },
    prepareUnique: true,
  });
});

test("Mongo index replay preserves BSON Int32 key directions and TTL seconds in its command", () => {
  const { key, options } = indexOptionsForMongoImport({
    name: "events_created_at_ttl",
    key: { createdAt: new Int32(1) },
    ns: "source.events",
    v: 2,
    expireAfterSeconds: new Int32(3600),
  });
  const command = BSON.deserialize(BSON.serialize({
    createIndexes: "events",
    indexes: [{ ...options, key: new Map(Object.entries(key)) }],
  }), mongoMigrationOptions());
  const index = command.indexes[0] as Document;
  const replayedKey = index.key as Document;

  assert.ok(replayedKey.createdAt instanceof Int32);
  assert.equal((replayedKey.createdAt as Int32).valueOf(), 1);
  assert.ok(index.expireAfterSeconds instanceof Int32);
  assert.equal((index.expireAfterSeconds as Int32).valueOf(), 3600);
});

test("Mongo migration preserves explicit null document identifiers", async () => {
  const stored: Document[] = [];
  const insertOptions: { forceServerObjectId: true }[] = [];
  const source = {
    find: (_filter: Document) => ({ batchSize: () => ({ async *[Symbol.asyncIterator]() { yield { _id: null, value: "kept" }; } }) }),
  };
  const target = {
    async insertMany(documents: Document[], options: { forceServerObjectId: true }) {
      insertOptions.push(options);
      stored.push(...documents);
    },
    async countDocuments() { return stored.length; },
  };

  await copyMongoDocuments(source, target);
  assert.deepEqual(insertOptions, [{ forceServerObjectId: true }]);
  assert.deepEqual(stored, [{ _id: null, value: "kept" }]);
});

test("Mongo migration rejects BSON Undefined values before inserting a batch", async () => {
  const raw = Buffer.alloc(8);
  raw.writeInt32LE(raw.length, 0);
  raw[4] = 0x06;
  raw[5] = 0x75;
  raw[6] = 0;
  raw[7] = 0;
  const document = BSON.deserialize(raw);
  assert.equal(Object.hasOwn(document, "u"), true);
  assert.equal(document.u, undefined);

  let inserted = false;
  const source = {
    find: (_filter: Document) => ({ batchSize: () => ({ async *[Symbol.asyncIterator]() { yield document; } }) }),
  };
  const target = {
    async insertMany() { inserted = true; },
    async countDocuments() { return 0; },
  };

  await assert.rejects(copyMongoDocuments(source, target), /deprecated BSON Undefined values/);
  assert.equal(inserted, false);
});

test("Mongo migration rejects deprecated top-level BSON DBPointer values before decoding", async () => {
  let inserted = false;
  const raw = rawDbPointerDocument();
  const source = {
    find: (_filter: Document, options: { raw?: boolean }) => {
      assert.equal(options.raw, true);
      return { batchSize: () => ({ async *[Symbol.asyncIterator]() { yield raw; } }) };
    },
  };
  const target = {
    async insertMany() { inserted = true; },
    async countDocuments() { return 0; },
  };

  await assert.rejects(copyMongoDocuments(source, target), /deprecated BSON DBPointer values/);
  assert.equal(inserted, false);
});

test("Mongo migration rejects nested BSON DBPointer values before inserting a batch", async () => {
  const child = rawDbPointerDocument("nestedPointer");
  const raw = rawBsonDocument(Buffer.concat([Buffer.from([0x03, ...Buffer.from("child\0")]), child]));
  let inserted = false;
  const source = {
    find: (_filter: Document, options: { raw?: boolean }) => {
      assert.equal(options.raw, true);
      return { batchSize: () => ({ async *[Symbol.asyncIterator]() { yield raw; } }) };
    },
  };
  const target = {
    async insertMany() { inserted = true; },
    async countDocuments() { return 0; },
  };

  await assert.rejects(copyMongoDocuments(source, target), /deprecated BSON DBPointer values/);
  assert.equal(inserted, false);
});

test("Mongo migration rejects malformed and unsupported raw BSON before deserialization", async () => {
  const wrongLength = Buffer.from(BSON.serialize({ text: "valid" }));
  wrongLength.writeInt32LE(wrongLength.readInt32LE(0) + 1, 0);

  const unterminatedString = Buffer.from(BSON.serialize({ text: "valid" }));
  const textOffset = unterminatedString.indexOf(Buffer.from("valid"));
  assert.notEqual(textOffset, -1);
  unterminatedString[textOffset + Buffer.byteLength("valid")] = 0x78;

  const unterminatedDocument = Buffer.from(BSON.serialize({ _id: 1 }));
  unterminatedDocument[unterminatedDocument.length - 1] = 0x01;

  const unsupportedType = rawBsonDocument(Buffer.concat([Buffer.from([0x14]), Buffer.from("value\0")]));

  await rejectRawMongoDocument(wrongLength, /malformed BSON/);
  await rejectRawMongoDocument(unterminatedString, /malformed BSON/);
  await rejectRawMongoDocument(unterminatedDocument, /malformed BSON/);
  await rejectRawMongoDocument(unsupportedType, /unsupported BSON types/);
});

test("Mongo migration rejects malformed BSON element boundaries before copying", async () => {
  const zeroLength = Buffer.alloc(4);
  const shortDocument = Buffer.alloc(4);
  shortDocument.writeInt32LE(4, 0);
  const negativeBinaryLength = Buffer.alloc(5);
  negativeBinaryLength.writeInt32LE(-1, 0);
  const tooShortCodeScope = Buffer.alloc(4);
  tooShortCodeScope.writeInt32LE(13, 0);

  const malformedDocuments = [
    rawBsonDocument(Buffer.concat([Buffer.from([0x0a]), Buffer.from("unterminated-key")])),
    rawBsonDocument(Buffer.concat([Buffer.from([0x02]), Buffer.from("text\0"), zeroLength])),
    rawBsonDocument(Buffer.concat([Buffer.from([0x03]), Buffer.from("nested\0"), shortDocument])),
    rawBsonDocument(Buffer.concat([Buffer.from([0x05]), Buffer.from("binary\0"), negativeBinaryLength])),
    rawBsonDocument(Buffer.concat([Buffer.from([0x0f]), Buffer.from("scoped\0"), tooShortCodeScope, rawBsonString(""), rawBsonDocument(Buffer.alloc(0))])),
  ];

  for (const raw of malformedDocuments) {
    await rejectRawMongoDocument(raw, /malformed BSON/);
  }
});

test("Mongo migration rejects negative binary lengths before lossy BSON decoding", async () => {
  const raw = rawBsonDocument(Buffer.concat([
    Buffer.from([0x05]), Buffer.from("broken\0"),
    Buffer.from([0xff, 0xff, 0xff, 0xff, 0x0a]),
    Buffer.from([0x0a]), Buffer.from("next\0"),
  ]));
  const source = {
    find: (_filter: Document) => ({ batchSize: () => ({ async *[Symbol.asyncIterator]() { yield raw; } }) }),
  };
  const target = { async insertMany() {}, async countDocuments() { return 0; } };
  await assert.rejects(copyMongoDocuments(source, target), (error: unknown) =>
    error instanceof MongoMigrationDataError && /malformed BSON/.test(error.message));
});

test("Mongo migration accepts raw BSON boundaries for empty values and supported BSON types", async () => {
  const code = rawBsonString("");
  const emptyScope = rawBsonDocument(Buffer.alloc(0));
  const scopeLength = Buffer.alloc(4);
  scopeLength.writeInt32LE(4 + code.length + emptyScope.length, 0);
  const minimumCodeScope = Buffer.concat([scopeLength, code, emptyScope]);
  assert.equal(minimumCodeScope.length, 14);

  const document = {
    emptyString: "",
    emptyObject: {},
    emptyArray: [],
    nested: { ok: true },
    array: [{ count: new Int32(1) }],
    binary: new Binary(Buffer.from([0, 1, 2])),
    emptyBinary: new Binary(Buffer.alloc(0)),
    objectId: new ObjectId(),
    bool: true,
    date: new Date(0),
    number: new Double(1.5),
    long: Long.fromNumber(2_147_483_648),
    decimal: Decimal128.fromString("1.25"),
    regex: new BSONRegExp("word", "i"),
    min: new MinKey(),
    max: new MaxKey(),
    code: new Code("", {}),
  };
  const stored: Document[] = [];
  const serialized = BSON.serialize(document);
  const explicitScopeElement = Buffer.concat([
    Buffer.from([0x0f]), Buffer.from("minimumCodeScope\0"), minimumCodeScope,
  ]);
  const raw = rawBsonDocument(Buffer.concat([serialized.subarray(4, serialized.length - 1), explicitScopeElement]));
  const source = {
    find: (_filter: Document, options: { raw?: boolean }) => {
      assert.equal(options.raw, true);
      return { batchSize: () => ({ async *[Symbol.asyncIterator]() { yield raw; } }) };
    },
  };
  const target = {
    async insertMany(documents: Document[]) { stored.push(...documents); },
    async countDocuments() { return stored.length; },
  };

  assert.deepEqual(await copyMongoDocuments(source, target), { copiedCount: 1, targetCount: 1 });
  assert.equal(stored[0]?.emptyString, "");
  assert.deepEqual(stored[0]?.emptyObject, {});
  assert.deepEqual(stored[0]?.emptyArray, []);
  assert.ok(stored[0]?.binary instanceof Binary);
  assert.ok(stored[0]?.emptyBinary instanceof Binary);
  assert.ok(stored[0]?.long instanceof Long);
  assert.ok(stored[0]?.code instanceof Code);
});

test("Mongo migration rejects a code scope without room for its embedded BSON document", async () => {
  const codeWithNoScopeDocument = Buffer.alloc(14);
  codeWithNoScopeDocument.writeInt32LE(14, 0);
  codeWithNoScopeDocument.writeInt32LE(6, 4);
  codeWithNoScopeDocument.write("abcde", 8, "ascii");
  codeWithNoScopeDocument[13] = 0;
  const malformed = rawBsonDocument(Buffer.concat([
    Buffer.from([0x0f]), Buffer.from("code\0"), codeWithNoScopeDocument,
  ]));
  const source = {
    find: (_filter: Document) => ({ batchSize: () => ({ async *[Symbol.asyncIterator]() { yield malformed; } }) }),
  };
  const target = { async insertMany() {}, async countDocuments() { return 0; } };
  await assert.rejects(copyMongoDocuments(source, target), (error: unknown) =>
    error instanceof MongoMigrationDataError && /malformed BSON/.test(error.message));
});

test("Mongo migration rejects DBPointer values inside arrays and JavaScript scopes", async () => {
  const pointer = Buffer.concat([
    Buffer.from([0x0c]),
    Buffer.from("0\0"),
    rawBsonString("legacy.namespace"),
    Buffer.from(new ObjectId().id),
  ]);
  const array = rawBsonDocument(pointer);
  const arrayDocument = rawBsonDocument(Buffer.concat([Buffer.from([0x04]), Buffer.from("items\0"), array]));

  const scope = rawDbPointerDocument("nestedPointer");
  const code = rawBsonString("return 1;");
  const codeScopeLength = Buffer.alloc(4);
  codeScopeLength.writeInt32LE(4 + code.length + scope.length, 0);
  const codeScope = Buffer.concat([codeScopeLength, code, scope]);
  const scopedDocument = rawBsonDocument(Buffer.concat([Buffer.from([0x0f]), Buffer.from("code\0"), codeScope]));

  await rejectRawMongoDocument(arrayDocument, /deprecated BSON DBPointer values/);
  await rejectRawMongoDocument(scopedDocument, /deprecated BSON DBPointer values/);
});

test("Mongo migration rejects nested undefined values in arrays before inserting a batch", async () => {
  let inserted = false;
  const source = {
    find: (_filter: Document) => ({ batchSize: () => ({ async *[Symbol.asyncIterator]() { yield { _id: 1, nested: [{ value: undefined }] }; } }) }),
  };
  const target = {
    async insertMany() { inserted = true; },
    async countDocuments() { return 0; },
  };

  await assert.rejects(copyMongoDocuments(source, target), /deprecated BSON Undefined values/);
  assert.equal(inserted, false);
});

test("Mongo migration does not mistake an omitted DBRef database for stored BSON Undefined", async () => {
  const options = mongoMigrationOptions();
  const document = BSON.deserialize(BSON.serialize({ ref: new DBRef("items", new ObjectId()) }), options);
  assert.ok(document.ref instanceof DBRef);
  assert.equal((document.ref as DBRef).db, undefined);
  const stored: Document[] = [];
  const source = {
    find: (_filter: Document) => ({ batchSize: () => ({ async *[Symbol.asyncIterator]() { yield document; } }) }),
  };
  const target = {
    async insertMany(documents: Document[]) { stored.push(...documents); },
    async countDocuments() { return stored.length; },
  };

  assert.deepEqual(await copyMongoDocuments(source, target), { copiedCount: 1, targetCount: 1 });
  assert.ok(stored[0]!.ref instanceof DBRef);
});

test("Mongo migration inspects DBRef fields but ignores its omitted database metadata", async () => {
  const document = { ref: new DBRef("items", new ObjectId(), undefined, { optional: undefined }) };
  let inserted = false;
  const source = {
    find: (_filter: Document) => ({ batchSize: () => ({ async *[Symbol.asyncIterator]() { yield document; } }) }),
  };
  const target = {
    async insertMany() { inserted = true; },
    async countDocuments() { return 0; },
  };

  await assert.rejects(copyMongoDocuments(source, target), /deprecated BSON Undefined values/);
  assert.equal(inserted, false);
});

test("Mongo migration ignores absent Code scope metadata and inspects present scopes", async () => {
  const stored: Document[] = [];
  const source = {
    find: (_filter: Document) => ({ batchSize: () => ({ async *[Symbol.asyncIterator]() { yield { code: new Code("return 1") }; } }) }),
  };
  const target = {
    async insertMany(documents: Document[]) { stored.push(...documents); },
    async countDocuments() { return stored.length; },
  };
  assert.deepEqual(await copyMongoDocuments(source, target), { copiedCount: 1, targetCount: 1 });

  let inserted = false;
  const scopedSource = {
    find: (_filter: Document) => ({ batchSize: () => ({ async *[Symbol.asyncIterator]() { yield { code: new Code("return value", { value: undefined }) }; } }) }),
  };
  const scopedTarget = {
    async insertMany() { inserted = true; },
    async countDocuments() { return 0; },
  };
  await assert.rejects(copyMongoDocuments(scopedSource, scopedTarget), /deprecated BSON Undefined values/);
  assert.equal(inserted, false);
});

test("Mongo migration inspects null-prototype documents but not BSON wrapper metadata", async () => {
  const pattern = new BSONRegExp("a b", "x");
  Object.defineProperty(pattern, "localMetadata", { value: undefined, enumerable: true });
  const stored: Document[] = [];
  const source = {
    find: (_filter: Document) => ({ batchSize: () => ({ async *[Symbol.asyncIterator]() { yield { pattern }; } }) }),
  };
  const target = {
    async insertMany(documents: Document[]) { stored.push(...documents); },
    async countDocuments() { return stored.length; },
  };
  assert.deepEqual(await copyMongoDocuments(source, target), { copiedCount: 1, targetCount: 1 });

  const nested = Object.create(null) as Document;
  nested.value = undefined;
  const invalidSource = {
    find: (_filter: Document) => ({ batchSize: () => ({ async *[Symbol.asyncIterator]() { yield { nested }; } }) }),
  };
  let inserted = false;
  const invalidTarget = {
    async insertMany() { inserted = true; },
    async countDocuments() { return 0; },
  };
  await assert.rejects(copyMongoDocuments(invalidSource, invalidTarget), /deprecated BSON Undefined values/);
  assert.equal(inserted, false);
});

test("Mongo copy preserves BSON numeric and regular expression types through a batch", async () => {
  const client = new MongoClient("mongodb://example.invalid", mongoMigrationOptions());
  try {
    assert.equal(client.bsonOptions.promoteLongs, false);
    assert.equal(client.bsonOptions.promoteValues, false);
    assert.equal(client.bsonOptions.bsonRegExp, true);
    const options = client.bsonOptions;
    const sourceDocument = BSON.deserialize(BSON.serialize({
      long: Long.fromNumber(42),
      double: new Double(42.5),
      pattern: new BSONRegExp("a b", "x"),
    }), options);
    const stored: Document[] = [];
    const source = {
      find: (_filter: Document, findOptions: { bsonRegExp?: boolean; promoteLongs?: boolean; promoteValues?: boolean }) => {
        assert.deepEqual(findOptions, { bsonRegExp: true, promoteLongs: false, promoteValues: false, raw: true });
        return {
          batchSize: () => ({ async *[Symbol.asyncIterator]() { yield BSON.serialize(sourceDocument); } }),
        };
      },
    };
    const target = {
      async insertMany(documents: Document[], insertOptions: { forceServerObjectId: true }) {
        assert.equal(insertOptions.forceServerObjectId, true);
        stored.push(...documents.map((document) => BSON.deserialize(BSON.serialize(document), options)));
      },
      async countDocuments() { return stored.length; },
    };

    assert.deepEqual(await copyMongoDocuments(source, target), { copiedCount: 1, targetCount: 1 });
    assert.equal(stored[0]!.long!._bsontype, "Long");
    assert.equal(stored[0]!.double!._bsontype, "Double");
    assert.ok(stored[0]!.pattern instanceof BSONRegExp);
    assert.equal((stored[0]!.pattern as BSONRegExp).pattern, "a b");
    assert.equal((stored[0]!.pattern as BSONRegExp).options, "x");
  } finally {
    await client.close();
  }
});

test("Mongo copy accepts a valid raw BSON document and keeps nested BSON types", async () => {
  const sourceDocument = {
    double: new Double(1.5),
    nested: { int: new Int32(42), long: Long.fromNumber(43), pattern: new BSONRegExp("abc", "i") },
    binary: new Binary(Buffer.from([1, 2, 3])),
    id: new ObjectId(),
    enabled: true,
    createdAt: new Date("2026-01-02T03:04:05.000Z"),
    missing: null,
    code: new Code("return 1;"),
    scopedCode: new Code("return answer;", { answer: new Int32(1) }),
    decimal: Decimal128.fromString("12.5"),
    minimum: new MinKey(),
    maximum: new MaxKey(),
  };
  const stored: Document[] = [];
  const source = {
    find: (_filter: Document, findOptions: { raw?: boolean }) => {
      assert.equal(findOptions.raw, true);
      return { batchSize: () => ({ async *[Symbol.asyncIterator]() { yield BSON.serialize(sourceDocument); } }) };
    },
  };
  const target = {
    async insertMany(documents: Document[]) { stored.push(...documents); },
    async countDocuments() { return stored.length; },
  };

  assert.deepEqual(await copyMongoDocuments(source, target), { copiedCount: 1, targetCount: 1 });
  const nested = stored[0]!.nested as Document;
  assert.ok(stored[0]!.double instanceof Double);
  assert.equal(nested.long!._bsontype, "Long");
  assert.ok(nested.int instanceof Int32);
  assert.ok(nested.pattern instanceof BSONRegExp);
  assert.ok(stored[0]!.binary instanceof Binary);
  assert.ok(stored[0]!.id instanceof ObjectId);
  assert.equal(stored[0]!.enabled, true);
  assert.ok(stored[0]!.createdAt instanceof Date);
  assert.equal(stored[0]!.missing, null);
  assert.ok(stored[0]!.code instanceof Code);
  assert.ok(stored[0]!.scopedCode instanceof Code);
  assert.ok(stored[0]!.decimal instanceof Decimal128);
  assert.ok(stored[0]!.minimum instanceof MinKey);
  assert.ok(stored[0]!.maximum instanceof MaxKey);
});

test("Mongo copy verifies documents actually streamed when TTL changes the earlier source count", async () => {
  const stored: Document[] = [];
  const source = {
    countDocuments: async () => 2,
    find: (_filter: Document) => ({
      batchSize: (size: number) => {
        assert.equal(size, 500);
        return {
          async *[Symbol.asyncIterator]() {
            yield { _id: "still-present" };
          },
        };
      },
    }),
  };
  const target = {
    async insertMany(documents: Document[]) { stored.push(...documents); },
    async countDocuments() { return Long.fromNumber(stored.length); },
  };

  assert.deepEqual(await copyMongoDocuments(source, target), { copiedCount: 1, targetCount: 1 });
  assert.deepEqual(stored, [{ _id: "still-present" }]);
});

test("Mongo copy flushes full batches and the final partial batch", async () => {
  const documents = Array.from({ length: 501 }, (_, _id) => ({ _id }));
  const batchSizes: number[] = [];
  const insertOptions: { forceServerObjectId: true }[] = [];
  let targetCount = 0;
  const source = {
    find: (_filter: Document) => ({
      batchSize: (size: number) => {
        assert.equal(size, 500);
        return { async *[Symbol.asyncIterator]() { yield* documents; } };
      },
    }),
  };
  const target = {
    async insertMany(batch: Document[], options: { forceServerObjectId: true }) {
      batchSizes.push(batch.length);
      insertOptions.push(options);
      targetCount += batch.length;
    },
    async countDocuments() { return targetCount; },
  };

  assert.deepEqual(await copyMongoDocuments(source, target), { copiedCount: 501, targetCount: 501 });
  assert.deepEqual(batchSizes, [500, 1]);
  assert.deepEqual(insertOptions, [{ forceServerObjectId: true }, { forceServerObjectId: true }]);
});

test("Mongo copy bounds batches by BSON bytes and keeps oversized documents alone", async () => {
  const documents = [
    { _id: 1, payload: "a".repeat(5_000_000) },
    { _id: 2, payload: "b".repeat(5_000_000) },
    { _id: 3, payload: "c".repeat(9_000_000) },
  ];
  const batchSizes: number[] = [];
  const source = {
    find: (_filter: Document) => ({
      batchSize: () => ({ async *[Symbol.asyncIterator]() { yield* documents; } }),
    }),
  };
  const target = {
    async insertMany(batch: Document[]) { batchSizes.push(batch.length); },
    async countDocuments() { return documents.length; },
  };

  assert.deepEqual(await copyMongoDocuments(source, target), { copiedCount: 3, targetCount: 3 });
  assert.deepEqual(batchSizes, [1, 1, 1]);
});

test("Mongo copy does not flush an empty batch before a first oversized document", async () => {
  const batchSizes: number[] = [];
  const document = { _id: 1, payload: "x".repeat(9_000_000) };
  const source = {
    find: (_filter: Document) => ({ batchSize: () => ({ async *[Symbol.asyncIterator]() { yield document; } }) }),
  };
  const target = {
    async insertMany(batch: Document[]) { batchSizes.push(batch.length); },
    async countDocuments() { return 1; },
  };

  assert.deepEqual(await copyMongoDocuments(source, target), { copiedCount: 1, targetCount: 1 });
  assert.deepEqual(batchSizes, [1]);
});

test("Mongo copy allows an exact byte-cap batch but flushes before exceeding it", async () => {
  const maxBytes = 8 * 1024 * 1024;
  const first = { _id: 1, payload: "a".repeat(4_000_000) };
  const second = { _id: 2, payload: "b".repeat(1) };
  second.payload = "b".repeat(second.payload.length + maxBytes - BSON.calculateObjectSize(first) - BSON.calculateObjectSize(second));
  const documents = [first, second, { _id: 3 }];
  assert.equal(BSON.calculateObjectSize(first) + BSON.calculateObjectSize(second), maxBytes);
  const batchSizes: number[] = [];
  const source = {
    find: (_filter: Document) => ({ batchSize: () => ({ async *[Symbol.asyncIterator]() { yield* documents; } }) }),
  };
  const target = {
    async insertMany(batch: Document[]) { batchSizes.push(batch.length); },
    async countDocuments() { return documents.length; },
  };

  assert.deepEqual(await copyMongoDocuments(source, target), { copiedCount: 3, targetCount: 3 });
  assert.deepEqual(batchSizes, [2, 1]);
});

test("Mongo copy propagates a later batch failure and exposes the partial target", async () => {
  const documents = Array.from({ length: 501 }, (_, _id) => ({ _id }));
  const stored: Document[] = [];
  let calls = 0;
  const source = {
    find: (_filter: Document) => ({ batchSize: () => ({ async *[Symbol.asyncIterator]() { yield* documents; } }) }),
  };
  const target = {
    async insertMany(batch: Document[]) {
      calls += 1;
      if (calls === 2) throw new Error("test write failure");
      stored.push(...batch);
    },
    async countDocuments() { return stored.length; },
  };

  await assert.rejects(copyMongoDocuments(source, target), /test write failure/);
  assert.equal(stored.length, 500);
});

test("Mongo copy does not insert an empty final batch", async () => {
  let inserted = false;
  const source = {
    find: (_filter: Document) => ({ batchSize: () => ({ async *[Symbol.asyncIterator]() {} }) }),
  };
  const target = {
    async insertMany() { inserted = true; },
    async countDocuments() { return 0; },
  };

  assert.deepEqual(await copyMongoDocuments(source, target), { copiedCount: 0, targetCount: 0 });
  assert.equal(inserted, false);
});
