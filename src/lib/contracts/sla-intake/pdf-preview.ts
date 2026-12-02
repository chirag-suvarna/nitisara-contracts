export const PDF_PREVIEW_ERROR = "This preview could not be opened. Generate the draft again.";

export const PDF_PREVIEW_MAX_ENCODED_LENGTH = 1_500_000;

/** Turns a draft PDF payload into bytes, or a message the preview can show instead of spinning. */
export function decodeDraftPdf(encoded: string): { bytes: Uint8Array } | { error: string } {
  if (typeof encoded !== "string") return { error: PDF_PREVIEW_ERROR };
  const compact = encoded.replace(/\s+/g, "");
  if (!compact || compact.length > PDF_PREVIEW_MAX_ENCODED_LENGTH || compact.length % 4 === 1 || !/^[A-Za-z0-9+/]+={0,2}$/.test(compact)) {
    return { error: PDF_PREVIEW_ERROR };
  }
  try {
    const binary = atob(compact);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index) & 0xff;
    const header = bytes.length >= 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d;
    if (!header) return { error: PDF_PREVIEW_ERROR };
    return { bytes };
  } catch {
    return { error: PDF_PREVIEW_ERROR };
  }
}
