import "server-only";

import { Client } from "@upstash/qstash";

import { qstashClientProps } from "@/lib/config/server-props";

let client: Client | undefined;

export function getQStash(): Client | null {
  const props = qstashClientProps(process.env);
  if (!props) return null;

  if (!client) client = new Client(props);
  return client;
}

