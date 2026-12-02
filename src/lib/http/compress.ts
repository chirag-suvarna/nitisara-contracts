import { brotliCompressSync, constants, deflateSync, gzipSync, zstdCompressSync } from "node:zlib";

export type ContentEncoding = "zstd" | "br" | "gzip" | "deflate";

const Q_VALUE = /^q=(0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/i;

function firstQuality(params: string): number {
  let start = 0;
  for (let index = 0; index <= params.length; index++) {
    if (index !== params.length && params.charCodeAt(index) !== 59) continue;
    const match = Q_VALUE.exec(params.slice(start, index).trim());
    if (match) return Number(match[1]);
    start = index + 1;
  }
  return 1;
}

function keepHigher(current: number, q: number): number {
  return Number.isNaN(current) || q > current ? q : current;
}

export function negotiateEncoding(header: string | null): ContentEncoding | null {
  if (header == null || header.trim() === "") return null;

  let zstd = Number.NaN;
  let br = Number.NaN;
  let gzip = Number.NaN;
  let deflate = Number.NaN;
  let identity = Number.NaN;
  let star = Number.NaN;
  let start = 0;

  for (let index = 0; index <= header.length; index++) {
    if (index !== header.length && header.charCodeAt(index) !== 44) continue;
    const part = header.slice(start, index);
    start = index + 1;
    const semi = part.indexOf(";");
    const rawName = (semi === -1 ? part : part.slice(0, semi)).trim();
    if (!rawName) continue;
    const name = rawName.toLowerCase();
    const q = semi === -1 ? 1 : firstQuality(part.slice(semi + 1));
    if (name === "zstd") zstd = keepHigher(zstd, q);
    else if (name === "br") br = keepHigher(br, q);
    else if (name === "gzip") gzip = keepHigher(gzip, q);
    else if (name === "deflate") deflate = keepHigher(deflate, q);
    else if (name === "identity") identity = keepHigher(identity, q);
    else if (name === "*") star = keepHigher(star, q);
  }

  const starQ = Number.isNaN(star) ? 0 : star;
  let best: ContentEncoding | null = null;
  let bestQ = 0;
  const zstdQ = Number.isNaN(zstd) ? starQ : zstd;
  const brQ = Number.isNaN(br) ? starQ : br;
  const gzipQ = Number.isNaN(gzip) ? starQ : gzip;
  const deflateQ = Number.isNaN(deflate) ? starQ : deflate;
  if (zstdQ > bestQ) {
    best = "zstd";
    bestQ = zstdQ;
  }
  if (brQ > bestQ) {
    best = "br";
    bestQ = brQ;
  }
  if (gzipQ > bestQ) {
    best = "gzip";
    bestQ = gzipQ;
  }
  if (deflateQ > bestQ) {
    best = "deflate";
    bestQ = deflateQ;
  }

  const identityQ = Number.isNaN(identity) ? 0 : identity;
  if (!best || bestQ <= 0 || identityQ > bestQ) return null;
  return best;
}

export function compressBody(body: Uint8Array, encoding: ContentEncoding): Uint8Array | null {
  const input = Buffer.from(body);
  let output: Buffer;
  if (encoding === "zstd") {
    output = zstdCompressSync(input, { params: { [constants.ZSTD_c_compressionLevel]: 3 } });
  } else if (encoding === "gzip") output = gzipSync(input);
  else if (encoding === "br") {
    output = brotliCompressSync(input, {
      params: { [constants.BROTLI_PARAM_QUALITY]: 5 },
    });
  } else output = deflateSync(input);

  if (output.byteLength >= input.byteLength) return null;
  return new Uint8Array(output);
}
