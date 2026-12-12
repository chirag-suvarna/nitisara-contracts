const staging = db.getSiblingDB("nitisara-staging-restore");
const canonical = globalThis.NITISARA_RESTORE_EXPECTATION;
if (!canonical || canonical.schemaVersion !== 3 || !canonical.validators || !Array.isArray(canonical.collections)
  || canonical.validationLevel !== "strict" || canonical.validationAction !== "error"
  || !Array.isArray(canonical.approvedIndexes)) {
  throw new Error("restore_canonical_schema_version_unsupported");
}
const canonicalNames = Object.keys(canonical.validators).sort();
const expected = [...canonical.collections].sort();
if (expected.length === 0 || expected.some((name) => typeof name !== "string")
  || new Set(expected).size !== expected.length
  || JSON.stringify(expected) !== JSON.stringify(canonical.collections)
  || JSON.stringify(canonicalNames) !== JSON.stringify(expected)
  || canonical.approvedIndexes.length === 0) {
  throw new Error("restore_canonical_validator_inventory_mismatch");
}

function normalizeValidator(value) {
  if (Array.isArray(value)) return value.map(normalizeValidator);
  if (value instanceof Date) return { $nitisaraBsonType: "date", value: value.toISOString() };
  if (typeof value === "number" && !Number.isFinite(value)) {
    return { $nitisaraNumber: Number.isNaN(value) ? "NaN" : value > 0 ? "+Infinity" : "-Infinity" };
  }
  if (value === null || typeof value !== "object") return value;
  if (typeof value._bsontype === "string") {
    if (["Int32", "Double", "Long"].includes(value._bsontype)) {
      const number = Number(value.toString());
      if (Number.isFinite(number) && (value._bsontype !== "Long" || Number.isSafeInteger(number))) return number;
      if (value._bsontype === "Double" && !Number.isFinite(number)) {
        return { $nitisaraNumber: Number.isNaN(number) ? "NaN" : number > 0 ? "+Infinity" : "-Infinity" };
      }
    }
    return { $nitisaraBsonType: value._bsontype, value: String(value) };
  }
  const normalized = {};
  for (const key of Object.keys(value).sort()) normalized[key] = normalizeValidator(value[key]);
  return normalized;
}

function validatorsMatch(actual, expectedValue) {
  return JSON.stringify(normalizeValidator(actual)) === JSON.stringify(normalizeValidator(expectedValue));
}

const names = staging.getCollectionNames().sort();
if (JSON.stringify(names) !== JSON.stringify(expected)) throw new Error("restore_collection_inventory_mismatch");

const version = staging.getCollection("schemaMigrations").find({}).sort({ _id: -1 }).limit(1).next();
const versionId = version?._id;
const versionType = versionId?._bsontype;
const supportedVersionType = Number.isSafeInteger(versionId) || versionType === "Int32" || versionType === "Long";
const numericVersion = typeof versionId === "number" ? versionId : supportedVersionType ? Number(versionId.toString()) : null;
if (!version || !supportedVersionType || numericVersion !== canonical.schemaVersion || typeof version.appliedAt !== "string") {
  throw new Error("restore_schema_version_mismatch");
}

let indexes = 0;
for (const name of expected) {
  const info = staging.getCollectionInfos({ name })[0];
  if (!info || !info.options || !Object.hasOwn(info.options, "validator")) {
    throw new Error(`restore_collection_validator_mismatch:${name}`);
  }
  if (info.options.validationLevel !== canonical.validationLevel) throw new Error(`restore_validation_level_mismatch:${name}`);
  if (info.options.validationAction !== canonical.validationAction) throw new Error(`restore_validation_action_mismatch:${name}`);
  if (!validatorsMatch(info.options.validator, canonical.validators[name])) throw new Error(`restore_validator_mismatch:${name}`);
  const actualIndexes = staging.getCollection(name).getIndexes();
  const expectedIndexes = canonical.approvedIndexes.filter((index) => index?.collection === name);
  if (expectedIndexes.some((index) => typeof index?.name !== "string" || !Array.isArray(index.key)
    || !index.options || typeof index.options !== "object")) {
    throw new Error("restore_canonical_index_definition_invalid");
  }
  const expectedByName = new Map(expectedIndexes.map((index) => [index.name, index]));
  if (expectedByName.size !== expectedIndexes.length) throw new Error("restore_canonical_index_definition_invalid");

  const actualByName = new Map();
  for (const actual of actualIndexes) {
    if (!actual || typeof actual.name !== "string" || actualByName.has(actual.name)) {
      throw new Error(`restore_index_inventory_mismatch:${name}`);
    }
    actualByName.set(actual.name, actual);
  }
  for (const [indexName, expectedIndex] of expectedByName) {
    const actual = actualByName.get(indexName);
    if (!actual) throw new Error(`restore_required_index_mismatch:${name}:${indexName}`);
    const actualKeys = actual.key && typeof actual.key === "object" && !Array.isArray(actual.key)
      ? Object.entries(actual.key).map(([field, direction]) => [field, normalizeValidator(direction)])
      : null;
    const actualOptions = Object.fromEntries(Object.keys(expectedIndex.options).map((option) => {
      const value = actual[option];
      return [option, value === undefined || value === false ? null : normalizeValidator(value)];
    }));
    const allowedKeys = new Set(["name", "key", "ns", "v", ...Object.keys(expectedIndex.options)]);
    const hasUnknownOption = Object.keys(actual).some((key) => !allowedKeys.has(key));
    const actualCanonical = {
      collection: name,
      name: actual.name,
      key: actualKeys,
      options: actualOptions,
    };
    if (hasUnknownOption || JSON.stringify(normalizeValidator(actualCanonical))
      !== JSON.stringify(normalizeValidator(expectedIndex))) {
      throw new Error(`restore_required_index_mismatch:${name}:${indexName}`);
    }
  }
  if (actualByName.size !== expectedByName.size) throw new Error(`restore_unapproved_index:${name}`);
  indexes += actualIndexes.length;
}
const total = expected.reduce((sum, name) => sum + staging.getCollection(name).countDocuments({}), 0);
print(`PASS isolated restore: schema=v${canonical.schemaVersion} collections=${expected.length} validators=${expected.length} canonical-indexes=${canonical.approvedIndexes.length} indexes=${indexes} documents=${total}`);
