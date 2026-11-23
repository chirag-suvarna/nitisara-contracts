import "server-only";

import { Redis } from "@upstash/redis";

import { redisRestProps } from "@/lib/config/server-props";

let client: Redis | undefined;

export function getRedis(): Redis | null {
  const props = redisRestProps(process.env);
  if (!props) return null;

  if (!client) client = new Redis(props);
  return client;
}
