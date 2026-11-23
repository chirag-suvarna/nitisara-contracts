import "server-only";

import { cronSecret, qstashReceiverProps } from "@/lib/config/server-props";
import { bearerValue, secretsMatch } from "@/lib/cron/secret";
import { verifyQStashRequest, type QStashDestination } from "@/lib/upstash/qstash-receiver";

export async function isCronAuthorized(request: Request, destination: QStashDestination): Promise<boolean> {
  const secret = cronSecret(process.env);
  if (secret) {
    const headerSecret = request.headers.get("x-cron-secret");
    const bearer = bearerValue(request.headers.get("authorization"));
    if ((headerSecret && secretsMatch(headerSecret, secret)) || (bearer && secretsMatch(bearer, secret))) {
      return true;
    }
  }

  return verifyQStashRequest(request, destination, qstashReceiverProps(process.env));
}
