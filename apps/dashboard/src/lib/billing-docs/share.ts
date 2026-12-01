import {
  GYM_NAME,
  buildInvoiceViewModel,
  buildReceiptViewModel,
} from "./format.ts";
import type { Invoice, Receipt } from "./types.ts";

export function buildReceiptShareText(receipt: Receipt): string {
  const model = buildReceiptViewModel(receipt);
  const applied = model.appliedTo
    .filter((row) => row.description && row.description !== "—")
    .map((row) =>
      row.amount ? `${row.description} (${row.amount})` : row.description,
    );
  const lines = [
    `${model.gymName} receipt`,
    "",
    model.rows.find((row) => row.label === "Person")?.value ?? "",
    ...(model.rows.find((row) => row.label === "Plan")?.value
      ? [model.rows.find((row) => row.label === "Plan")!.value]
      : []),
    `Amount received: ${model.amount}`,
    `Payment: ${model.rows.find((row) => row.label === "Payment")?.value ?? ""}`,
    `Received by ${model.rows.find((row) => row.label === "Received by")?.value ?? ""}`,
    model.dateLine,
    ...(applied.length ? [`Applied to: ${applied.join("; ")}`] : []),
    `Balance remaining: ${model.balanceRemaining}`,
    model.receiptCode,
    ...(model.notes ? [`Note: ${model.notes}`] : []),
  ];
  return lines.filter((line, index) => line || index === 1).join("\n");
}

export function buildInvoiceShareText(invoice: Invoice): string {
  const model = buildInvoiceViewModel(invoice);
  const lines = [
    `${model.gymName} invoice ${model.invoiceNumber}`,
    "",
    model.billToName,
    ...(model.billToPlan ? [model.billToPlan] : []),
    `Amount: ${model.total}`,
    `Issued: ${model.issued}`,
    `Due: ${model.due}`,
    `Status: ${model.statusLabel}`,
    `Amount paid: ${model.amountPaid}`,
    `Balance due: ${model.balanceDue}`,
    ...(model.notes ? [`Note: ${model.notes}`] : []),
  ];
  return lines.join("\n");
}

export function buildReceiptEmailSubject(payerName: string): string {
  const who = payerName.trim();
  return who ? `${GYM_NAME} receipt — ${who}` : `${GYM_NAME} receipt`;
}

export function buildInvoiceEmailSubject(
  invoiceNumber: string,
  payerName: string,
): string {
  const number = invoiceNumber.trim();
  const who = payerName.trim();
  if (number && who) return `${GYM_NAME} invoice ${number} — ${who}`;
  if (number) return `${GYM_NAME} invoice ${number}`;
  return who ? `${GYM_NAME} invoice — ${who}` : `${GYM_NAME} invoice`;
}

export function buildBillingMailtoHref(params: {
  to?: string | null;
  subject: string;
  body: string;
}): string {
  const query = `subject=${encodeURIComponent(params.subject)}&body=${encodeURIComponent(params.body)}`;
  const to = params.to?.trim() ?? "";
  return to ? `mailto:${to}?${query}` : `mailto:?${query}`;
}

export type ShareResult = "shared" | "copied" | "failed";

export type ShareAdapters = {
  share?: (data: ShareData) => Promise<void>;
  writeText?: (text: string) => Promise<void>;
  href?: string;
};

export async function shareBillingDocument(
  input: {
    title: string;
    text: string;
    url?: string | null;
  },
  adapters: ShareAdapters = {},
): Promise<ShareResult> {
  const url =
    input.url?.trim() ||
    adapters.href ||
    (typeof globalThis.location?.href === "string"
      ? globalThis.location.href
      : "");
  const share =
    adapters.share ??
    globalThis.navigator?.share?.bind(globalThis.navigator);
  const writeText =
    adapters.writeText ??
    globalThis.navigator?.clipboard?.writeText?.bind(
      globalThis.navigator.clipboard,
    );
  try {
    if (share) {
      const payload: ShareData = { title: input.title, text: input.text };
      if (url) payload.url = url;
      await share(payload);
      return "shared";
    }
  } catch {
    /* fall through to copy-link */
  }
  try {
    const link = url || input.text;
    if (!writeText) return "failed";
    await writeText(link);
    return "copied";
  } catch {
    return "failed";
  }
}
