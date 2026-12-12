import { GYM_TIME_ZONE, parseBillingDate } from "../../lib/billing-docs/format.ts";

export type AtlasInvoiceStatus = "issued" | "sent" | "paid" | "void";

export function atlasInvoiceStatus(
  raw: string | null | undefined,
): AtlasInvoiceStatus {
  const value = (raw ?? "").trim().toLowerCase();
  if (value === "paid") return "paid";
  if (value === "void") return "void";
  if (value === "sent") return "sent";
  return "issued";
}

export function invoiceStatusLabel(raw: string | null | undefined): string {
  const kind = atlasInvoiceStatus(raw);
  if (kind === "paid") return "PAID";
  if (kind === "void") return "VOID";
  if (kind === "sent") return "SENT";
  return "ISSUED";
}

export function isOpenAtlasInvoice(status: AtlasInvoiceStatus): boolean {
  return status === "issued" || status === "sent";
}

export function formatInvoiceSentAt(
  sentAt: string | null | undefined,
): string | null {
  const trimmed = sentAt?.trim();
  if (!trimmed) return null;
  const parsed = parseBillingDate(trimmed);
  if (!parsed) return null;
  const date = new Intl.DateTimeFormat("en-US", {
    timeZone: GYM_TIME_ZONE,
    month: "short",
    day: "numeric",
  }).format(parsed);
  return `Sent ${date}`;
}
