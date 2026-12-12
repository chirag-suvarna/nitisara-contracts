import { MongoClient, type Collection, type Db, type Document } from "mongodb";
import { recoverStaleContractOperations } from "./src/lib/mongo/contract-operations.ts";
import { BUILTIN_PLANS } from "./src/lib/contracts/plans.ts";
import { blankReview } from "./src/lib/contracts/review.ts";

const uri = process.env.MONGODB_URI;
const dbName = process.env.MONGODB_DB;
if (!uri || !dbName) throw new Error("qualification_configuration_missing");

function barrier(point: string): Promise<void> {
  if (!process.send) throw new Error("qualification_ipc_missing");
  process.send({ type: "barrier", point });
  return new Promise((resolveBarrier) => {
    process.once("message", (message: unknown) => {
      if (message !== "continue") throw new Error("qualification_barrier_message_invalid");
      resolveBarrier();
    });
  });
}

function instrumentCollection(collection: Collection<Document>, name: string, pauseAt: string | undefined): Collection<Document> {
  return new Proxy(collection, {
    get(target, property) {
      const method = Reflect.get(target, property, target) as unknown;
      if (name === "contractOperations" && property === "find" && typeof method === "function") {
        return (...args: unknown[]) => {
          const cursor = Reflect.apply(method, target, args) as object;
          let cursorProxy: object;
          cursorProxy = new Proxy(cursor, {
            get(cursorTarget, cursorProperty) {
              const cursorMethod = Reflect.get(cursorTarget, cursorProperty, cursorTarget) as unknown;
              if (cursorProperty === "toArray" && typeof cursorMethod === "function") {
                return async (...cursorArgs: unknown[]) => {
                  const rows = await Reflect.apply(cursorMethod, cursorTarget, cursorArgs) as unknown[];
                  if (pauseAt === "afterCandidates") await barrier("afterCandidates");
                  return rows;
                };
              }
              if (typeof cursorMethod !== "function") return cursorMethod;
              return (...cursorArgs: unknown[]) => {
                const result = Reflect.apply(cursorMethod, cursorTarget, cursorArgs) as unknown;
                return result === cursorTarget ? cursorProxy : result;
              };
            },
          });
          return cursorProxy;
        };
      }
      if (name === "contractOperations" && property === "findOneAndUpdate" && typeof method === "function") {
        return async (...args: unknown[]) => {
          const result = await Reflect.apply(method, target, args) as unknown;
          if (result && pauseAt === "afterLease") await barrier("afterLease");
          return result;
        };
      }
      if (typeof method !== "function") return method;
      return (...args: unknown[]) => Reflect.apply(method, target, args);
    },
  });
}

function instrumentDb(db: Db, pauseAt: string | undefined): Db {
  return new Proxy(db, {
    get(target, property) {
      if (property === "collection") {
        return (name: string) => instrumentCollection(target.collection(name), name, pauseAt);
      }
      const value = Reflect.get(target, property, target) as unknown;
      if (typeof value !== "function") return value;
      return (...args: unknown[]) => Reflect.apply(value, target, args);
    },
  });
}

const mode = process.env.QUAL_MODE;
if (mode === "recover") {
  const nowText = process.env.QUAL_NOW;
  if (!nowText) throw new Error("qualification_time_missing");
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5_000 });
  try {
    await client.connect();
    const result = await recoverStaleContractOperations(instrumentDb(client.db(dbName), process.env.QUAL_PAUSE), new Date(nowText));
    console.log(JSON.stringify({ kind: "recover", result }));
  } finally {
    await client.close();
    if (process.connected) process.disconnect();
  }
} else if (mode === "insert") {
  const ownerId = process.env.QUAL_OWNER_ID;
  const operationId = process.env.QUAL_OPERATION_ID;
  const leaseId = process.env.QUAL_LEASE_ID;
  const title = process.env.QUAL_TITLE;
  if (!ownerId || !operationId || !leaseId || !title) throw new Error("qualification_insert_input_missing");
  const store = await import("./src/lib/mongo/store.ts");
  const client = await import("./src/lib/mongo/client.ts");
  const result = await store.insertContract(ownerId, {
    id: operationId, title, templateId: "qualification-template", templateName: "Qualification template",
    pa: "Synthetic Provider", pb: "Synthetic Customer", date: "2026-12-09", term: "30 days", amount: "1000", city: "Pune", extra: "",
    notes: "Synthetic replica set qualification", opts: { conf: false, term: false, disp: false }, custom: {},
    sections: [{ h: "Synthetic", p: "No user content." }], review: blankReview(), fileKey: null,
  }, BUILTIN_PLANS, { id: operationId, leaseId });
  console.log(JSON.stringify({ kind: "insert", ok: result.ok, ...(result.ok ? { contractId: result.contract.id } : { error: result.error }) }));
  await client.getMongoClient()?.close();
  if (process.connected) process.disconnect();
  process.exitCode = result.ok ? 0 : 1;
} else {
  throw new Error("qualification_mode_invalid");
}
