import type { GenerateInput } from "@/lib/contracts/input";

import { type ApiFailure, errorText } from "./client-api";

/** Download a generated file. Returns an error string, or null after the browser starts the download. */
export async function downloadGenerated(
  input: GenerateInput | { contractId: string; version: "original" | "reviewed" },
  format: "pdf" | "rtf",
): Promise<string | null> {
  try {
    const response = await fetch("/api/v1/contracts/file", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ format, ...input }),
    });
    if (!response.ok) {
      const data = (await response.json().catch(() => ({ error: "invalid_body" }))) as ApiFailure;
      return errorText(data, "The file could not be downloaded.");
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const named = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") || "");
    link.href = url;
    link.download = named?.[1] || (format === "rtf" ? "contract.rtf" : "contract.pdf");
    link.style.display = "none";
    document.body.append(link);
    try {
      link.click();
    } finally {
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    return null;
  } catch {
    return "The file could not be downloaded.";
  }
}
