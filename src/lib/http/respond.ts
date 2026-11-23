import { NextResponse } from "next/server";

export function jsonResponse(
  body: unknown,
  init: { status?: number; headers?: HeadersInit } = {},
): NextResponse {
  const headers = new Headers(init.headers);
  if (!headers.has("Cache-Control")) headers.set("Cache-Control", "no-store");
  headers.set("Content-Type", "application/json; charset=utf-8");
  // Next strips Content-Encoding from Route Handler responses and owns HTTP compression.
  return NextResponse.json(body, { status: init.status, headers });
}
