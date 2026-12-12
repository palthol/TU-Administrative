import {
  PAYMENT_METHODS,
  type AppliedChargeRow,
  type Invoice,
  type InvoiceStatus,
  type InvoiceViewModel,
  type PaymentMethod,
  type Receipt,
  type ReceiptViewModel,
} from "./types.ts";

export const GYM_NAME = "Temple Underground";
export const GYM_TIME_ZONE = "America/New_York";
export const RECEIPT_KICKER = "Temple Underground · Receipt";
export const INVOICE_KICKER = "Temple Underground · Invoice";

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  cash: "Cash",
  card: "Card",
  cashapp: "Cash App",
  venmo: "Venmo",
  paypal: "PayPal",
  zelle: "Zelle",
  other: "Other",
};

export const INVOICE_STATUS_LABEL: Record<InvoiceStatus, string> = {
  draft: "Draft",
  issued: "Issued",
  sent: "Sent",
  paid: "Paid",
  void: "Void",
};

const UUID_LIKE =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

export function formatUsdFromCents(cents: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(cents / 100);
}

export function splitUsd(formatted: string): {
  currencySymbol: string;
  amountDigits: string;
} {
  const match = formatted.match(/^([^0-9-]*)(-?[\d,]+(?:\.\d+)?)$/);
  if (!match) return { currencySymbol: "$", amountDigits: formatted };
  return { currencySymbol: match[1] || "$", amountDigits: match[2] };
}

export function paymentMethodLabel(method: string): string {
  if ((PAYMENT_METHODS as readonly string[]).includes(method)) {
    return PAYMENT_METHOD_LABEL[method as PaymentMethod];
  }
  const trimmed = method.trim();
  if (!trimmed) return "";
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

export function formatReceiptCode(codeOrId: string): string {
  const trimmed = codeOrId.trim();
  const branded = /^TU-([A-Z0-9]{6,12})$/i.exec(trimmed);
  if (branded) return `TU-${branded[1].toUpperCase()}`;
  const hex = trimmed
    .replace(/-/g, "")
    .replace(/[^0-9a-f]/gi, "")
    .slice(0, 8)
    .toUpperCase();
  return hex ? `TU-${hex}` : "";
}

export function formatInvoiceNumber(value: number | string): string {
  const trimmed = String(value).trim();
  const branded = /^INV-(\d+)$/i.exec(trimmed);
  if (branded) {
    return `INV-${branded[1].padStart(4, "0")}`;
  }
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return "";
  return `INV-${digits.padStart(4, "0")}`;
}

function gymDate(
  value: Date,
  options: Intl.DateTimeFormatOptions,
): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: GYM_TIME_ZONE,
    ...options,
  }).format(value);
}

export function parseBillingDate(value: string): Date | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const noon = new Date(`${trimmed}T12:00:00Z`);
    return Number.isNaN(noon.getTime()) ? null : noon;
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function formatBillingDate(value: string): string {
  const parsed = parseBillingDate(value);
  if (!parsed) return "";
  return gymDate(parsed, { month: "short", day: "numeric", year: "numeric" });
}

export function formatBillingDateTime(value: string): string {
  const parsed = parseBillingDate(value);
  if (!parsed) return "";
  const datePart = gymDate(parsed, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const timePart = gymDate(parsed, {
    hour: "numeric",
    minute: "2-digit",
  });
  return `${datePart} · ${timePart} ET`;
}

function gymName(value?: string | null): string {
  const trimmed = value?.trim();
  return trimmed || GYM_NAME;
}

function appliedChargeRows(receipt: Receipt): AppliedChargeRow[] {
  if (!receipt.payment.allocations.length) {
    return [{ description: "—", amount: "" }];
  }
  return receipt.payment.allocations.map((allocation) => ({
    description:
      allocation.charge?.description.trim() ||
      receipt.plan_name?.trim() ||
      "Charge",
    amount: formatUsdFromCents(allocation.amount_cents),
  }));
}

export function buildReceiptViewModel(receipt: Receipt): ReceiptViewModel {
  const amount = formatUsdFromCents(receipt.payment.amount_cents);
  const split = splitUsd(amount);
  const plan = receipt.plan_name?.trim() ?? "";
  return {
    gymName: gymName(receipt.gym_name),
    title: "Receipt",
    kicker: RECEIPT_KICKER,
    amount,
    currencySymbol: split.currencySymbol,
    amountDigits: split.amountDigits,
    dateLine: formatBillingDateTime(receipt.payment.paid_at),
    rows: [
      { label: "Person", value: receipt.payer_name.trim() },
      { label: "Plan", value: plan },
      {
        label: "Payment",
        value: paymentMethodLabel(receipt.payment.method),
      },
      { label: "Received by", value: receipt.payment.issued_by.trim() },
    ],
    appliedTo: appliedChargeRows(receipt),
    balanceRemaining: formatUsdFromCents(receipt.balance_remaining_cents),
    balancePositive: receipt.balance_remaining_cents > 0,
    receiptCode: formatReceiptCode(receipt.receipt_code || receipt.receipt_id),
    notes: receipt.payment.notes?.trim() ?? "",
  };
}

export function buildInvoiceViewModel(invoice: Invoice): InvoiceViewModel {
  const amount = formatUsdFromCents(invoice.total_cents);
  const split = splitUsd(amount);
  const plan = invoice.bill_to.plan_name?.trim() ?? "";
  const status = invoice.status;
  return {
    gymName: gymName(invoice.gym_name),
    title: "Invoice",
    kicker: INVOICE_KICKER,
    amount,
    currencySymbol: split.currencySymbol,
    amountDigits: split.amountDigits,
    dateLine: formatBillingDateTime(invoice.issued_at),
    rows: [
      { label: "Person", value: invoice.bill_to.name.trim() },
      { label: "Plan", value: plan },
      { label: "Issued", value: formatBillingDate(invoice.issued_at) },
      { label: "Due", value: formatBillingDate(invoice.due_at) },
      {
        label: "Status",
        value: INVOICE_STATUS_LABEL[status].toUpperCase(),
        gold: status === "sent",
      },
    ],
    statusLabel: INVOICE_STATUS_LABEL[status].toUpperCase(),
    status,
    invoiceNumber: formatInvoiceNumber(invoice.invoice_number),
    billToName: invoice.bill_to.name.trim(),
    billToPlan: plan,
    billToEmail: invoice.bill_to.email?.trim() ?? "",
    billToAddress: (invoice.bill_to.address_lines ?? [])
      .map((line) => line.trim())
      .filter(Boolean),
    issued: formatBillingDate(invoice.issued_at),
    due: formatBillingDate(invoice.due_at),
    lineItems: invoice.line_items.map((item) => ({
      description: item.description.trim(),
      quantity: item.quantity === 1 ? "" : String(item.quantity),
      amount: formatUsdFromCents(item.amount_cents),
    })),
    subtotal: formatUsdFromCents(invoice.subtotal_cents),
    discount:
      invoice.discount_cents && invoice.discount_cents > 0
        ? formatUsdFromCents(invoice.discount_cents)
        : null,
    total: amount,
    amountPaid: formatUsdFromCents(invoice.amount_paid_cents),
    balanceDue: formatUsdFromCents(invoice.balance_due_cents),
    balancePositive: invoice.balance_due_cents > 0,
    notes: invoice.notes?.trim() ?? "",
  };
}

export function visibleReceiptText(model: ReceiptViewModel): string {
  return [
    model.gymName,
    model.title,
    model.kicker,
    model.amount,
    model.dateLine,
    ...model.rows.map((row) => `${row.label} ${row.value}`),
    ...model.appliedTo.map((row) => `${row.description} ${row.amount}`),
    model.balanceRemaining,
    model.receiptCode,
    model.notes,
  ].join("\n");
}

export function visibleInvoiceText(model: InvoiceViewModel): string {
  return [
    model.gymName,
    model.title,
    model.kicker,
    model.amount,
    model.dateLine,
    ...model.rows.map((row) => `${row.label} ${row.value}`),
    model.invoiceNumber,
    model.billToName,
    model.billToPlan,
    model.billToEmail,
    ...model.billToAddress,
    model.issued,
    model.due,
    ...model.lineItems.map((row) => `${row.description} ${row.amount}`),
    model.subtotal,
    model.discount ?? "",
    model.total,
    model.amountPaid,
    model.balanceDue,
    model.notes,
  ].join("\n");
}

export function containsDatabaseId(
  haystack: string,
  ...ids: Array<string | null | undefined>
): boolean {
  if (UUID_LIKE.test(haystack)) return true;
  return ids.some((id) => {
    const value = id?.trim();
    if (!value) return false;
    return haystack.includes(value);
  });
}

