export type MongoPoolOptions = {
  maxPoolSize: number;
  minPoolSize: number;
  maxIdleTimeMS: number;
  serverSelectionTimeoutMS: number;
  connectTimeoutMS: number;
  socketTimeoutMS: number;
};

// One Vercel serverless instance. The pool stays small and drops idle sockets.
// These numbers are not measured against a live cluster.
export function mongoPoolOptions(): MongoPoolOptions {
  return {
    maxPoolSize: 5,
    minPoolSize: 0,
    maxIdleTimeMS: 20_000,
    serverSelectionTimeoutMS: 5_000,
    connectTimeoutMS: 10_000,
    socketTimeoutMS: 20_000,
  };
}
