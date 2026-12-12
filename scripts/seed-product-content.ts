import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

import { MongoClient } from "mongodb";
import { Redis } from "@upstash/redis";

import { redisRestProps } from "../src/lib/config/server-props";
import { projectSlug } from "../src/lib/config/slug";
import { mongoPoolOptions } from "../src/lib/mongo/options";
import { productReleaseFromManifest } from "../src/lib/contracts/product-release-source";
import { parseProductRelease, readActiveProductReleasePointer } from "../src/lib/contracts/product-release";
import { cacheEnvironment, publicProductContentCacheKey } from "../src/lib/upstash/cache-keys";

const ROOT = process.cwd();
const PACK_ROOT = path.resolve(ROOT, "buildpack/rulepack");

async function invalidatePublicProductContent(): Promise<void> {
  const redisProps = redisRestProps(process.env);
  const slug = projectSlug(process.env.PROJECT_SLUG);
  if (!redisProps || !slug) return;
  const key = publicProductContentCacheKey(slug, cacheEnvironment(process.env.VERCEL_ENV, process.env.NODE_ENV));
  try {
    await new Redis(redisProps).del(key);
  } catch {
    console.error("Product release changed, but public cache invalidation failed; its TTL will clear the entry.");
  }
}

function manifestChecksums(manifest: string): Map<string, string> | null {
  const section = /^sha256:\s*\r?\n((?:[ \t]+[^\r\n]+\r?\n?)+)/m.exec(manifest)?.[1];
  if (!section) return null;
  const hashes = new Map<string, string>();
  for (const line of section.split(/\r?\n/u)) {
    if (!line.trim()) continue;
    const match = /^\s{2}([^:]+):\s*([a-f0-9]{64})\s*$/u.exec(line);
    if (!match || hashes.has(match[1])) return null;
    hashes.set(match[1], match[2]);
  }
  return hashes.size ? hashes : null;
}

async function readVerifiedSourceFiles(manifest: string): Promise<Record<string, string> | null> {
  const checksums = manifestChecksums(manifest);
  if (!checksums) return null;
  const verified: Record<string, string> = Object.create(null);
  for (const [relative, expected] of checksums) {
    const resolved = path.resolve(PACK_ROOT, relative);
    if (!resolved.startsWith(PACK_ROOT + path.sep)) return null;
    let bytes: Buffer;
    try { bytes = await readFile(resolved); } catch { return null; }
    const actual = createHash("sha256").update(bytes).digest("hex");
    if (actual !== expected) return null;
    verified[relative] = actual;
  }
  return verified;
}

async function main() {
  const manifestPath = path.join(PACK_ROOT, "manifest.yaml");
  let manifest: string;
  try { manifest = await readFile(manifestPath, "utf8"); } catch {
    console.error("Product content seed refused: build-pack manifest is missing.");
    process.exitCode = 1;
    return;
  }
  const sourceFiles = await readVerifiedSourceFiles(manifest);
  const release = sourceFiles && productReleaseFromManifest(manifest, sourceFiles);
  if (!release || !parseProductRelease(release)) {
    console.error("Product content seed refused: version, approval metadata, or source checksums are invalid.");
    process.exitCode = 1;
    return;
  }

  const write = process.argv.includes("--write");
  const activate = process.argv.includes("--activate");
  const inspect = process.argv.includes("--inspect");
  console.log(`Validated product release ${release._id} (${release.status}); ${release.catalog.length} catalogue template; ${release.plans.length} plans; ${release.promos.length} promos.`);
  if (write && release.status !== "signed_off") {
    console.error("Product content seed refused: this draft has no verified cryptographic approval; no database connection or write was attempted.");
    process.exitCode = 1;
    return;
  }
  if (!write && !inspect) {
    console.log("Dry run only. Pass --write to insert this immutable release and create the active pointer if it is absent.");
    return;
  }

  const uri = process.env.MONGODB_URI;
  const database = process.env.MONGODB_DB;
  if (!uri || !database) {
    console.error("Product content seed refused: MONGODB_URI and MONGODB_DB are required.");
    process.exitCode = 1;
    return;
  }

  const client = new MongoClient(uri, mongoPoolOptions());
  try {
    await client.connect();
    const db = client.db(database);
    const settings = db.collection<{ _id: string; releaseId: string; sourceDigest: string }>("productSettings");
    const currentRaw = await settings.findOne({ _id: "active-product-release" });
    const current = readActiveProductReleasePointer(currentRaw);
    if (inspect) {
      if (!current) {
        console.log("MongoDB has no valid active product release pointer.");
      } else {
        const active = parseProductRelease(await db.collection<{ _id: string } & Record<string, unknown>>("productReleases").findOne({ _id: current.releaseId }));
        console.log(active && active.sourceDigest === current.sourceDigest
          ? `MongoDB active product release: ${active._id} (${active.status}).`
          : "MongoDB active product pointer does not match a valid immutable release.");
      }
      return;
    }
    if (current && (current.releaseId !== release._id || current.sourceDigest !== release.sourceDigest) && !activate) {
      console.error("A different valid product release is active. Review it, then use --activate to switch the pointer explicitly.");
      process.exitCode = 1;
      return;
    }
    if (currentRaw && !current) {
      console.error("MongoDB has an invalid active product pointer; no release data was changed.");
      process.exitCode = 1;
      return;
    }
    const releaseCollection = db.collection<{ _id: string; sourceDigest: string } & Record<string, unknown>>("productReleases");
    await releaseCollection.updateOne({ _id: release._id }, { $setOnInsert: release }, { upsert: true });
    const stored = parseProductRelease(await releaseCollection.findOne({ _id: release._id }));
    if (!stored || stored.sourceDigest !== release.sourceDigest) {
      console.error("Product content seed refused: an existing release with this id has different content.");
      process.exitCode = 1;
      return;
    }

    if (!current) {
      await settings.updateOne({ _id: "active-product-release" }, { $setOnInsert: {
        releaseId: release._id, sourceDigest: release.sourceDigest,
      } }, { upsert: true });
      const inserted = await settings.findOne({ _id: "active-product-release" });
      if (inserted?.releaseId === release._id && inserted.sourceDigest === release.sourceDigest) {
        await invalidatePublicProductContent();
        console.log("Inserted the active product release pointer.");
        return;
      }
      console.error("Another product release was activated concurrently; no pointer was overwritten.");
      process.exitCode = 1;
      return;
    }
    if (current.releaseId === release._id && current.sourceDigest === release.sourceDigest) {
      console.log("The validated release is already active; no data changed.");
      return;
    }
    if (!activate) {
      console.error("A different product release is active. Review it, then use --activate to switch the pointer explicitly.");
      process.exitCode = 1;
      return;
    }
    const changed = await settings.updateOne(
      { _id: "active-product-release", releaseId: current.releaseId, sourceDigest: current.sourceDigest },
      { $set: { releaseId: release._id, sourceDigest: release.sourceDigest } },
    );
    if (changed.modifiedCount !== 1) {
      console.error("Product content activation conflicted with another update; no release pointer was overwritten.");
      process.exitCode = 1;
      return;
    }
    await invalidatePublicProductContent();
    console.log("Activated the validated product release.");
  } catch {
    console.error("Product content seed failed; MongoDB details were not printed.");
    process.exitCode = 1;
  } finally {
    await client.close().catch(() => undefined);
  }
}

main().catch(() => {
  console.error("Product content seed failed; no provider response or secret values were printed.");
  process.exitCode = 1;
});
