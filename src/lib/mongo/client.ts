import "server-only";

import { MongoClient, type Db } from "mongodb";

import { mongoTarget } from "@/lib/config/server-props";
import { createMongoConnectionLifecycle } from "@/lib/mongo/connection-lifecycle";
import { mongoPoolOptions } from "@/lib/mongo/options";

const lifecycle = createMongoConnectionLifecycle(() => {
  const uri = mongoTarget(process.env).uri;
  return uri ? new MongoClient(uri, mongoPoolOptions()) : null;
});

export function getMongoClient(): MongoClient | null {
  return lifecycle.getClient();
}

export async function getMongoDb(): Promise<Db | null> {
  const database = mongoTarget(process.env).database;
  if (!database) return null;
  const mongo = await lifecycle.connect();
  return mongo ? mongo.db(database) : null;
}
