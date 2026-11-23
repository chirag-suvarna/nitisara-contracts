import { Receiver } from "@upstash/qstash";

import type { QStashReceiverProps } from "../config/server-props";
import { readLimitedText } from "../http/limits";

export type QStashDestination = "/api/cron" | "/api/v1/email";

export async function verifyQStashRequest(request: Request, destination: QStashDestination, props: QStashReceiverProps | null): Promise<boolean> {
  const signature = request.headers.get("upstash-signature");
  if (!signature || !props) return false;

  try {
    const body = await readLimitedText(request.clone());
    return await new Receiver(props).verify({ signature, body, url: `${props.origin}${destination}` });
  } catch {
    return false;
  }
}
