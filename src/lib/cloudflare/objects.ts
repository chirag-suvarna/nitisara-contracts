import "server-only";

import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3ServiceException } from "@aws-sdk/client-s3";
import * as Sentry from "@sentry/nextjs";

import { contractObjectKey } from "@/lib/contracts/access";

import { getR2, getR2Bucket } from "./r2";

export async function putContractPdf(
  userId: string,
  contractId: string,
  bytes: Uint8Array,
): Promise<{ ok: true; key: string } | { ok: false; error: "storage_unavailable" }> {
  const client = getR2();
  const bucket = getR2Bucket();
  const key = contractObjectKey(userId, contractId);
  if (!client || !bucket || !key) {
    return { ok: false, error: "storage_unavailable" };
  }
  try {
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: bytes,
        ContentType: "application/pdf",
        CacheControl: "private, max-age=3600",
      }),
    );
    return { ok: true, key };
  } catch {
    Sentry.captureException(new Error("storage_unavailable"));
    return { ok: false, error: "storage_unavailable" };
  }
}

export async function deleteContractObject(key: string): Promise<boolean> {
  const client = getR2();
  const bucket = getR2Bucket();
  if (!client || !bucket) return false;
  if (!key.startsWith("contracts/") || key.includes("..") || key.includes("\\")) return false;
  try {
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    return true;
  } catch {
    Sentry.captureException(new Error("storage_unavailable"));
    return false;
  }
}

export async function readContractPdf(
  userId: string,
  contractId: string,
  fileKey: string,
): Promise<{ ok: true; stream: ReadableStream | null } | { ok: false }> {
  const client = getR2();
  const bucket = getR2Bucket();
  if (!client || !bucket || contractObjectKey(userId, contractId) !== fileKey) return { ok: false };
  try {
    const file = await client.send(new GetObjectCommand({ Bucket: bucket, Key: fileKey }));
    return { ok: true, stream: file.Body?.transformToWebStream() ?? null };
  } catch (error) {
    if (error instanceof S3ServiceException && error.name === "NoSuchKey") return { ok: true, stream: null };
    Sentry.captureException(new Error("storage_unavailable"));
    return { ok: false };
  }
}
