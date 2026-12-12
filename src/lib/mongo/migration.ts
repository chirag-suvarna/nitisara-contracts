import { BSON, Code, DBRef, type Document } from "mongodb";
import type { CreateIndexesOptions, FindOptions } from "mongodb";

const MAX_MONGO_COPY_BATCH_DOCUMENTS = 500;
const MAX_MONGO_COPY_BATCH_BYTES = 8 * 1024 * 1024;

export type MongoMigrationSource = {
  find(filter: Document, options: Pick<FindOptions, "bsonRegExp" | "promoteLongs" | "promoteValues" | "raw">): {
    batchSize(size: number): AsyncIterable<Document | Buffer>;
  };
};

export type MongoMigrationTarget = {
  insertMany(documents: Document[], options: { forceServerObjectId: true }): Promise<unknown>;
  countDocuments(): Promise<unknown>;
};

export function supportsMongoMigrationCollection(collection: { name: string; type?: string }): boolean {
  return collection.type === "collection" && !collection.name.startsWith("system.");
}

export function supportsMongoMigrationCollections(collections: readonly { name: string; type?: string }[]): boolean {
  return collections.length > 0 && collections.every(supportsMongoMigrationCollection);
}

export function supportsMongoMigrationTopology(hello: { msg?: unknown }): boolean {
  return hello.msg !== "isdbgrid";
}

export function collectionOptionsForMongoImport(options: Document): { creationOptions: Document; validationOptions?: Document } {
  const { validator, validationLevel, validationAction, ...creationOptions } = options;
  const validationOptions = validator && typeof validator === "object"
    ? { validator, ...(validationLevel === undefined ? {} : { validationLevel }), ...(validationAction === undefined ? {} : { validationAction }) }
    : undefined;
  return {
    creationOptions,
    ...(validationOptions ? { validationOptions: validationOptions as Document } : {}),
  };
}

export function indexOptionsForMongoImport(index: Document): { key: Document; options: CreateIndexesOptions; prepareUnique?: true } {
  const { key, name, ns: _namespace, v: _version, prepareUnique, ...options } = index;
  return {
    key: key as Document,
    options: { ...options, name } as CreateIndexesOptions,
    ...(prepareUnique === true ? { prepareUnique: true } : {}),
  };
}

export class MongoMigrationDataError extends Error {}

function bsonBounds(buffer: Buffer, offset: number, length: number, end: number): void {
  if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) || length < 0 || offset < 0 || offset + length > end) {
    throw new MongoMigrationDataError("source documents contain malformed BSON; use a lossless migration before cutover");
  }
}

function bsonCStringEnd(buffer: Buffer, offset: number, end: number): number {
  bsonBounds(buffer, offset, 1, end);
  const terminator = buffer.indexOf(0, offset);
  if (terminator < 0 || terminator >= end) {
    throw new MongoMigrationDataError("source documents contain malformed BSON; use a lossless migration before cutover");
  }
  return terminator + 1;
}

function bsonStringEnd(buffer: Buffer, offset: number, end: number): number {
  bsonBounds(buffer, offset, 4, end);
  const length = buffer.readInt32LE(offset);
  if (length < 1) {
    throw new MongoMigrationDataError("source documents contain malformed BSON; use a lossless migration before cutover");
  }
  const stringEnd = offset + 4 + length;
  bsonBounds(buffer, offset, 4 + length, end);
  if (buffer[stringEnd - 1] !== 0) {
    throw new MongoMigrationDataError("source documents contain malformed BSON; use a lossless migration before cutover");
  }
  return stringEnd;
}

function containsBsonDbPointer(buffer: Buffer, offset = 0, boundary = buffer.length): boolean {
  bsonBounds(buffer, offset, 4, boundary);
  const length = buffer.readInt32LE(offset);
  if (length < 5) {
    throw new MongoMigrationDataError("source documents contain malformed BSON; use a lossless migration before cutover");
  }
  const end = offset + length;
  bsonBounds(buffer, offset, length, boundary);
  if (buffer[end - 1] !== 0) {
    throw new MongoMigrationDataError("source documents contain malformed BSON; use a lossless migration before cutover");
  }

  let cursor = offset + 4;
  while (cursor < end - 1) {
    const type = buffer[cursor]!;
    cursor = bsonCStringEnd(buffer, cursor + 1, end - 1);
    let payloadEnd: number;
    switch (type) {
      case 0x01: payloadEnd = cursor + 8; break;
      case 0x02:
      case 0x0d:
      case 0x0e: payloadEnd = bsonStringEnd(buffer, cursor, end - 1); break;
      case 0x03:
      case 0x04: {
        if (containsBsonDbPointer(buffer, cursor, end - 1)) return true;
        payloadEnd = cursor + buffer.readInt32LE(cursor);
        break;
      }
      case 0x05: {
        bsonBounds(buffer, cursor, 5, end - 1);
        const binaryLength = buffer.readInt32LE(cursor);
        if (binaryLength < 0) {
          throw new MongoMigrationDataError("source documents contain malformed BSON; use a lossless migration before cutover");
        }
        payloadEnd = cursor + 5 + binaryLength;
        break;
      }
      case 0x06:
      case 0x0a:
      case 0x7f:
      case 0xff: payloadEnd = cursor; break;
      case 0x07: payloadEnd = cursor + 12; break;
      case 0x08: payloadEnd = cursor + 1; break;
      case 0x09:
      case 0x11:
      case 0x12: payloadEnd = cursor + 8; break;
      case 0x0b: payloadEnd = bsonCStringEnd(buffer, bsonCStringEnd(buffer, cursor, end - 1), end - 1); break;
      case 0x0c: {
        const namespaceEnd = bsonStringEnd(buffer, cursor, end - 1);
        bsonBounds(buffer, namespaceEnd, 12, end - 1);
        return true;
      }
      case 0x0f: {
        bsonBounds(buffer, cursor, 4, end - 1);
        const totalLength = buffer.readInt32LE(cursor);
        const scopeEnd = cursor + totalLength;
        if (totalLength < 14) {
          throw new MongoMigrationDataError("source documents contain malformed BSON; use a lossless migration before cutover");
        }
        bsonBounds(buffer, cursor, totalLength, end - 1);
        const scopeStart = bsonStringEnd(buffer, cursor + 4, scopeEnd);
        if (scopeStart >= scopeEnd) {
          throw new MongoMigrationDataError("source documents contain malformed BSON; use a lossless migration before cutover");
        }
        if (containsBsonDbPointer(buffer, scopeStart, scopeEnd)) return true;
        payloadEnd = scopeEnd;
        break;
      }
      case 0x10: payloadEnd = cursor + 4; break;
      case 0x13: payloadEnd = cursor + 16; break;
      default:
        throw new MongoMigrationDataError("source documents contain unsupported BSON types; use a lossless migration before cutover");
    }
    bsonBounds(buffer, cursor, payloadEnd - cursor, end - 1);
    cursor = payloadEnd;
  }
  if (cursor !== end - 1) {
    throw new MongoMigrationDataError("source documents contain malformed BSON; use a lossless migration before cutover");
  }
  return false;
}

function containsUndefinedValue(value: unknown): boolean {
  let values: unknown[];
  switch (typeof value) {
    case "undefined": return true;
    case "object":
      if (value === null) return false;
      if (value instanceof DBRef) return containsUndefinedValue(value.oid) || containsUndefinedValue(value.fields);
      if (value instanceof Code) return value.scope ? containsUndefinedValue(value.scope) : false;
      if (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) return false;
      values = Array.isArray(value) ? value : Object.values(value);
      break;
    default: return false;
  }
  for (const item of values) if (containsUndefinedValue(item)) return true;
  return false;
}

export async function copyMongoDocuments(
  source: MongoMigrationSource,
  target: MongoMigrationTarget,
): Promise<{ copiedCount: number; targetCount: number }> {
  const cursor = source.find({}, { bsonRegExp: true, promoteLongs: false, promoteValues: false, raw: true }).batchSize(500);
  let batch: Document[] = [];
  let batchBytes = 0;
  let copiedCount = 0;
  const flushBatch = async () => {
    await target.insertMany(batch, { forceServerObjectId: true });
    copiedCount += batch.length;
    batch = [];
    batchBytes = 0;
  };
  for await (const rawDocument of cursor) {
    if (Buffer.isBuffer(rawDocument) && containsBsonDbPointer(rawDocument)) {
      throw new MongoMigrationDataError("source documents contain deprecated BSON DBPointer values; use a lossless migration before cutover");
    }
    const document = Buffer.isBuffer(rawDocument)
      ? BSON.deserialize(rawDocument, { bsonRegExp: true, promoteLongs: false, promoteValues: false })
      : rawDocument;
    if (containsUndefinedValue(document)) {
      throw new MongoMigrationDataError("source documents contain deprecated BSON Undefined values; use a lossless migration before cutover");
    }
    const documentBytes = BSON.calculateObjectSize(document);
    if (batch.length > 0 && (batch.length >= MAX_MONGO_COPY_BATCH_DOCUMENTS || batchBytes + documentBytes > MAX_MONGO_COPY_BATCH_BYTES)) {
      await flushBatch();
    }
    batch.push(document);
    batchBytes += documentBytes;
  }
  if (batch.length > 0) await flushBatch();
  return { copiedCount, targetCount: Number(await target.countDocuments()) };
}
