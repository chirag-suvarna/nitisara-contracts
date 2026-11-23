import "server-only";

import { MongoClient, type Db } from "mongodb";

import { mongoTarget } from "@/lib/config/server-props";
import { mongoPoolOptions } from "@/lib/mongo/options";

let client: MongoClient | undefined;
let connecting: Promise<MongoClient> | undefined;

export function getMongoClient(): MongoClient | null {
  const uri = mongoTarget(process.env).uri;
  if (!uri) return null;
  if (!client) client = new MongoClient(uri, mongoPoolOptions());
  return client;
}

export async function getMongoDb(): Promise<Db | null> {
  const database = mongoTarget(process.env).database;
  const mongo = getMongoClient();
  if (!mongo || !database) return null;
  try {
    if (!connecting) connecting = mongo.connect();
    const connected = await connecting;
    return connected.db(database);
  } catch (error) {
    connecting = undefined;
    client = undefined;
    throw error;
  }
}
