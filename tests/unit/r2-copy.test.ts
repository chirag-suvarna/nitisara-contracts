import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";

import { HeadBucketCommand, S3Client } from "@aws-sdk/client-s3";
import { HttpRequest, HttpResponse } from "@smithy/core/protocols";

import { copyObjectIfAbsent, createR2MigrationClient, createR2TargetBucket, existingR2TargetError, inspectR2Target, r2CopySource, r2TargetCreationFailureError, reviewedR2TargetError, R2_MIGRATION_HTTP_OPTIONS } from "../../src/lib/cloudflare/r2-copy";

test("R2 migration rejects an existing bucket when its access mode cannot be verified", () => {
  assert.match(existingR2TargetError(false), /already exists.*r2\.dev and custom domains/i);
  assert.match(existingR2TargetError(true), /not empty/);
});

test("R2 target preflight accepts a 404 only from HeadBucket, not the emptiness listing", async () => {
  const notFound = Object.assign(new Error("not found"), { $metadata: { httpStatusCode: 404 } });
  assert.deepEqual(await inspectR2Target(async () => { throw notFound; }, async () => {
    assert.fail("a missing bucket must not be listed");
  }), { exists: false });

  await assert.rejects(
    inspectR2Target(async () => undefined, async () => { throw notFound; }),
    (error) => error === notFound,
  );

  await assert.rejects(
    inspectR2Target(async () => { throw new Error("provider detail"); }, async () => false),
    { message: "target R2 bucket cannot be checked; no objects were copied" },
  );
});

test("R2 migration defaults to bounded connection and rejecting request timeouts", () => {
  assert.deepEqual(R2_MIGRATION_HTTP_OPTIONS, {
    connectionTimeout: 10_000,
    requestTimeout: 600_000,
    socketTimeout: 600_000,
    throwOnRequestTimeout: true,
  });
});

test("R2 migration client uses the configured HTTP handler", () => {
  const client = createR2MigrationClient({
    region: "auto",
    endpoint: "https://example.invalid",
    credentials: { accessKeyId: "token-for-test", secretAccessKey: "token-for-test" },
  });
  try {
    assert.ok(client instanceof S3Client);
  } finally {
    if (client instanceof S3Client) client.destroy();
  }
});

test("R2 target creation recovery tells operators to verify ownership before cleanup", () => {
  assert.match(r2TargetCreationFailureError(), /verify the exact target bucket and its ownership/i);
  assert.match(r2TargetCreationFailureError(), /Do not delete it automatically/i);
});

test("R2 target creation hides provider errors and never suggests automatic deletion", async () => {
  await assert.rejects(createR2TargetBucket(async () => { throw new Error("provider response includes secrets"); }), {
    message: r2TargetCreationFailureError(),
  });
});

test("reviewed R2 targets must be empty before migration", () => {
  assert.equal(reviewedR2TargetError(false), null);
  assert.match(reviewedR2TargetError(true) ?? "", /must remain empty/);
});

test("R2 copy sources include the required leading slash and encode key path segments", () => {
  assert.equal(r2CopySource("source bucket", "folder/a b#c.pdf"), "/source%20bucket/folder/a%20b%23c.pdf");
});

test("R2 copy command only writes when its destination key is absent", async () => {
  let destinationCondition: string | undefined;
  let sourceCondition: string | undefined;
  let copySource: string | undefined;
  let authorization: string | undefined;
  const client = new S3Client({
    region: "auto",
    endpoint: "https://example.invalid",
    credentials: { accessKeyId: "token-for-test", secretAccessKey: "token-for-test" },
    requestHandler: {
      async handle(request: HttpRequest) {
        assert.ok(HttpRequest.isInstance(request));
        destinationCondition = request.headers["cf-copy-destination-if-none-match"];
        sourceCondition = request.headers["x-amz-copy-source-if-match"];
        copySource = request.headers["x-amz-copy-source"];
        authorization = request.headers.authorization;
        return {
          response: new HttpResponse({
            statusCode: 200,
            headers: {},
            body: new TextEncoder().encode('<CopyObjectResult><ETag>"test"</ETag></CopyObjectResult>'),
          }),
        };
      },
      destroy() {},
    },
  });
  const command = copyObjectIfAbsent({
    Bucket: "target-bucket",
    Key: "source/key",
    CopySource: r2CopySource("source-bucket", "source/key"),
    CopySourceIfMatch: '"source-etag"',
  });
  assert.deepEqual(command.middlewareStack.identify(), ["r2CopyDestinationIfAbsent - build"]);

  try {
    await client.send(command);
  } finally {
    client.destroy();
  }

  assert.equal(destinationCondition, "*");
  assert.equal(sourceCondition, '"source-etag"');
  assert.equal(copySource, "/source-bucket/source/key");
  assert.match(authorization ?? "", /SignedHeaders=[^,]*cf-copy-destination-if-none-match/);
});

test("R2 copy rejects a missing serialized HTTP request", async () => {
  const command = copyObjectIfAbsent({
    Bucket: "target-bucket",
    Key: "source/key",
    CopySource: "source-bucket/source/key",
    CopySourceIfMatch: '"source-etag"',
  });
  const handler = command.middlewareStack.resolve(
    async () => ({ response: new HttpResponse({ statusCode: 200, headers: {}, body: new Uint8Array() }) }),
    { clientName: "S3Client", commandName: "CopyObject" },
  );

  await assert.rejects(handler({ input: command.input }), /R2 CopyObject request was not an HTTP request/);
});

test("R2 migration requests reject when the endpoint stalls", async () => {
  const server = createServer(() => {});
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  let client: S3Client | undefined;

  try {
    client = createR2MigrationClient({
      region: "auto",
      endpoint: `http://127.0.0.1:${address.port}`,
      credentials: { accessKeyId: "token-for-test", secretAccessKey: "token-for-test" },
      maxAttempts: 1,
    }, { connectionTimeout: 1_000, requestTimeout: 25, throwOnRequestTimeout: true });
    assert.ok(client instanceof S3Client);
    await assert.rejects(client.send(copyObjectIfAbsent({
      Bucket: "target-bucket",
      Key: "source/key",
      CopySource: "source-bucket/source/key",
      CopySourceIfMatch: '"source-etag"',
    })), { name: "TimeoutError" });
  } finally {
    if (client instanceof S3Client) client.destroy();
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("R2 migration socket timeout rejects a response that stalls after headers", async () => {
  const server = createServer((_request, response) => {
    response.writeHead(200, { "content-type": "application/xml" });
    response.write("<CopyObjectResult>");
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  let client: S3Client | undefined;

  try {
    client = createR2MigrationClient({
      region: "auto",
      endpoint: `http://127.0.0.1:${address.port}`,
      credentials: { accessKeyId: "token-for-test", secretAccessKey: "token-for-test" },
      maxAttempts: 1,
    }, { connectionTimeout: 1_000, requestTimeout: 1_000, socketTimeout: 25, throwOnRequestTimeout: true });
    assert.ok(client instanceof S3Client);
    await assert.rejects(client.send(copyObjectIfAbsent({
      Bucket: "target-bucket",
      Key: "source/key",
      CopySource: "source-bucket/source/key",
      CopySourceIfMatch: '"source-etag"',
    })), { name: "TimeoutError" });
  } finally {
    if (client instanceof S3Client) client.destroy();
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
