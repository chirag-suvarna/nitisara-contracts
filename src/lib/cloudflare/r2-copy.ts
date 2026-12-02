import { CopyObjectCommand, S3Client, type CopyObjectCommandInput } from "@aws-sdk/client-s3";
import { HttpRequest } from "@smithy/core/protocols";
import { NodeHttpHandler, type NodeHttpHandlerOptions } from "@smithy/node-http-handler";

export const R2_MIGRATION_HTTP_OPTIONS = Object.freeze({
  connectionTimeout: 10_000,
  requestTimeout: 600_000,
  socketTimeout: 600_000,
  throwOnRequestTimeout: true,
}) satisfies NodeHttpHandlerOptions;

export const createR2MigrationClient = (
  config: ConstructorParameters<typeof S3Client>[0],
  httpOptions: NodeHttpHandlerOptions = R2_MIGRATION_HTTP_OPTIONS,
): S3Client => new S3Client({ ...config, requestHandler: new NodeHttpHandler(httpOptions) });

export function existingR2TargetError(hasObjects: boolean): string {
  return hasObjects
    ? "target R2 bucket is not empty; no objects were copied"
    : "target R2 bucket already exists and its public-access settings, including r2.dev and custom domains, cannot be verified through the S3 API; use a newly created private target bucket";
}

export function r2TargetCreationFailureError(): string {
  return "R2 target bucket creation failed or was not acknowledged; verify the exact target bucket and its ownership before cleanup. Do not delete it automatically; remove it only after confirming this failed run created the empty target.";
}

export async function createR2TargetBucket(create: () => Promise<unknown>): Promise<void> {
  try {
    await create();
  } catch {
    throw new Error(r2TargetCreationFailureError());
  }
}

export function reviewedR2TargetError(hasObjects: boolean): string | null {
  return hasObjects ? "reviewed R2 target must remain empty before copying; no objects were copied" : null;
}

export function r2CopySource(bucket: string, key: string): string {
  const escapedKey = key.split("/").map(encodeURIComponent).join("/");
  return `/${encodeURIComponent(bucket)}/${escapedKey}`;
}

export async function inspectR2Target(
  headBucket: () => Promise<unknown>,
  listObjects: () => Promise<boolean>,
): Promise<{ exists: false } | { exists: true; hasObjects: boolean }> {
  try {
    await headBucket();
  } catch (error) {
    const metadata = error && typeof error === "object"
      ? (error as { $metadata?: { httpStatusCode?: unknown } }).$metadata
      : undefined;
    if (metadata?.httpStatusCode === 404) return { exists: false };
    throw new Error("target R2 bucket cannot be checked; no objects were copied");
  }

  return { exists: true, hasObjects: await listObjects() };
}

export function copyObjectIfAbsent(input: CopyObjectCommandInput & { CopySourceIfMatch: string }): CopyObjectCommand {
  const command = new CopyObjectCommand(input);
  command.middlewareStack.add(
    (next) => async (args) => {
      if (!HttpRequest.isInstance(args.request)) throw new Error("R2 CopyObject request was not an HTTP request");
      // R2 exposes CopyObject destination conditions through its custom header.
      args.request.headers["cf-copy-destination-if-none-match"] = "*";
      return next(args);
    },
    { step: "build", name: "r2CopyDestinationIfAbsent" },
  );
  return command;
}
