export type MongoConnectionClient = {
  connect(): Promise<unknown>;
  close(): Promise<unknown>;
};

function closeFailedClient(client: MongoConnectionClient): void {
  try {
    void client.close().catch(() => undefined);
  } catch {
    // Preserve the original connection failure; cleanup is best effort.
  }
}

export function createMongoConnectionLifecycle<Client extends MongoConnectionClient>(createClient: () => Client | null) {
  let client: Client | null = null;
  let connecting: Promise<void> | null = null;

  function getClient(): Client | null {
    if (!client) client = createClient();
    return client;
  }

  async function connect(): Promise<Client | null> {
    const current = getClient();
    if (!current) return null;

    if (!connecting) {
      // Defer invocation so synchronous driver throws use the same reset path.
      connecting = Promise.resolve().then(() => current.connect()).then(() => undefined);
    }
    const attempt = connecting;

    try {
      await attempt;
      return current;
    } catch (error) {
      if (client === current && connecting === attempt) {
        client = null;
        connecting = null;
        closeFailedClient(current);
      }
      throw error;
    }
  }

  return { getClient, connect };
}
