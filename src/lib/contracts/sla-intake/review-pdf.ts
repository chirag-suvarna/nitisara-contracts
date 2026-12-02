import { buildPdf } from "../pdf";
import { slaDraftPreviewModel } from "./preview-model";
import type { SlaDraftSection } from "./render";

/** Creates the SLA draft PDF from the same page layout used by the on-screen preview. */
export function buildSlaDraftPdf(sections: readonly SlaDraftSection[]): Uint8Array {
  return buildPdf(slaDraftPreviewModel(sections));
}
