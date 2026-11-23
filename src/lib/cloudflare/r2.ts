import "server-only";

import { S3Client } from "@aws-sdk/client-s3";

import { r2BucketName, r2ClientProps } from "@/lib/config/server-props";

let client: S3Client | undefined;

export function getR2(): S3Client | null {
  const props = r2ClientProps(process.env);
  if (!props) return null;

  if (!client) client = new S3Client(props);
  return client;
}

export function getR2Bucket(): string | null {
  return r2BucketName(process.env);
}
