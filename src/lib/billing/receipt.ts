import { CYCLE_META } from "../contracts/checkout";
import { buildPdfLines } from "../contracts/pdf";
import { REVERSAL_LABELS } from "./reversal";
import { paymentAmount, PROVIDER_LABELS, type PaymentReceipt } from "./terms";

export function sandboxReceiptPdf(receipt: PaymentReceipt, reference: string): Uint8Array {
  const details = [
    `Plan: ${CYCLE_META[receipt.cycle].billName}`,
    `Amount: ${paymentAmount(receipt.amountMinor, receipt.currency)}`,
    `Provider: ${PROVIDER_LABELS[receipt.provider]}`,
    `Checkout: ${receipt.id}`,
    `Payment reference: ${reference}`,
    receipt.paidAt ? `Confirmed (UTC): ${receipt.paidAt}` : `Checkout created (UTC): ${receipt.createdAt}`,
    ...(receipt.reversal ? [`Status: ${REVERSAL_LABELS[receipt.reversal.reason]}`, `Updated (UTC): ${receipt.reversal.at}`] : []),
  ];
  return buildPdfLines([
    { t: "CONTRACT PDF GENERATOR", size: 9 },
    { t: "Sandbox payment receipt", size: 17, bold: true },
    { t: "", size: 11 },
    { t: "Test transaction. No money was charged.", size: 11 },
    { t: "", size: 11 },
    ...details.map((t) => ({ t, size: 11 })),
  ]);
}
