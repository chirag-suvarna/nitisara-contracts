import "server-only";

import { Redis } from "@upstash/redis";

import { redisRestProps } from "@/lib/config/server-props";
import { upstashRequestOptions } from "./redis-options";

let client: Redis | undefined;

export function getRedis(): Redis | null {
  const props = redisRestProps(process.env);
  if (!props) return null;

  if (!client) client = new Redis({ ...props, ...upstashRequestOptions() });
  return client;
}
