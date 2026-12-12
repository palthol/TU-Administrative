import { localDate } from "../../lib/operator.ts";
import {
  formatInvoiceNumber,
  formatReceiptCode,
  paymentMethodLabel,
} from "../../lib/billing-docs/format.ts";
import type {
  Invoice,
  PaymentMethod,
  Receipt,
} from "../../lib/billing-docs/types.ts";
import type { PayerPerson } from "./payer-search.ts";
import { payerDisplayName, payerFirstName } from "./payer-search.ts";
import { parseAmountCents, splitAmount } from "./amount-input.ts";

export const CHARGE_DUE_DAYS = 14;
export const DEFAULT_CHARGE_DESCRIPTION = "Manual charge";
export const LEDGER_PAYMENT_METHODS = ["cash", "card", "other"] as const;

export type BillingPath = "pay" | "charge";
export type BillingStep = "amount" | "who" | "method" | "result";
export type BillingAction = "record" | "owed";
export type LedgerPaymentMethod = (typeof LEDGER_PAYMENT_METHODS)[number];
export type FlowMethodId =
  | "cash"
  | "card"
  | "venmo"
  | "zelle"
  | "cashapp"
  | "other";
export type PaymentBlock = "zero_amount" | "nothing_owed" | "overpayment";
export type AmountDisplayVariant = "amount" | "who" | "result";

export type FlowMethod = {
  id: FlowMethodId;
  index: string;
  label: string;
};

export const FLOW_METHODS: readonly FlowMethod[] = [
  { id: "cash", index: "01", label: "Cash" },
  { id: "card", index: "02", label: "Card" },
  { id: "venmo", index: "03", label: "Venmo" },
  { id: "zelle", index: "04", label: "Zelle" },
  { id: "cashapp", index: "05", label: "Cash App" },
  { id: "other", index: "06", label: "Other" },
];

const FLOW_METHOD_TO_PAYMENT: Record<FlowMethodId, PaymentMethod> = {
  cash: "cash",
  card: "card",
  venmo: "venmo",
  zelle: "zelle",
  cashapp: "cashapp",
  other: "other",
};

export function choosePath(action: BillingAction): BillingPath {
  return action === "owed" ? "charge" : "pay";
}

export function stepAfterAmount(): BillingStep {
  return "who";
}

export function stepAfterWho(path: BillingPath): BillingStep {
  return path === "pay" ? "method" : "result";
}

export function stepIndexLabel(step: BillingStep): string {
  if (step === "amount") return "01";
  if (step === "who") return "02";
  if (step === "method") return "03";
  return "DONE";
}

export function progressFor(step: BillingStep): number {
  if (step === "amount") return 1 / 3;
  if (step === "who") return 2 / 3;
  return 1;
}

export function amountVariantFor(step: BillingStep): AmountDisplayVariant {
  if (step === "amount") return "amount";
  if (step === "result") return "result";
  return "who";
}

export function amountKicker(
  step: BillingStep,
  path: BillingPath | null,
): string | null {
  if (step === "amount" || !path) return null;
  if (step === "who" || step === "method") {
    return path === "pay" ? "PAYMENT" : "CHARGE";
  }
  return path === "pay"
    ? "TEMPLE UNDERGROUND · RECEIPT"
    : "TEMPLE UNDERGROUND · INVOICE";
}

export function leftControl(step: BillingStep): "close" | "back" | "none" {
  if (step === "amount") return "close";
  if (step === "who" || step === "method") return "back";
  return "none";
}

export function backStep(step: BillingStep, path: BillingPath): BillingStep {
  if (step === "method") return "who";
  if (step === "who") return "amount";
  if (step === "result") return path === "pay" ? "method" : "who";
  return "amount";
}

export function addDaysIso(isoDate: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function defaultChargeDueAt(todayIso: string = localDate()): string {
  return addDaysIso(todayIso, CHARGE_DUE_DAYS);
}

export function isIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value.trim());
}

export function chargeDescriptionFor(person: PayerPerson | null): string {
  const plan = person?.plan?.trim();
  if (plan && plan !== "No plan" && plan !== "No plan yet") return plan;
  return DEFAULT_CHARGE_DESCRIPTION;
}

export function chargeButtonLabel(person: PayerPerson | null): string {
  return `Charge ${payerFirstName(person ?? { firstName: "this person" })} →`;
}

export function recordButtonLabel(cents: number): string {
  const dollars = Math.floor(cents / 100);
  const fraction = String(Math.abs(cents % 100)).padStart(2, "0");
  return `Record $${dollars.toLocaleString("en-US")}.${fraction} →`;
}

export function finalizeAmountRaw(raw: string): string {
  if (!raw) return raw;
  const { integer, fraction, hasDot } = splitAmount(raw);
  if (!integer && !hasDot) return raw;
  const whole = integer || "0";
  return `${whole}.${`${fraction}00`.slice(0, 2)}`;
}

export function paymentRecordGate(
  amountCents: number,
  balanceOwedCents: number,
): { ok: true } | { ok: false; reason: PaymentBlock } {
  if (!Number.isInteger(amountCents) || amountCents <= 0) {
    return { ok: false, reason: "zero_amount" };
  }
  if (!Number.isInteger(balanceOwedCents) || balanceOwedCents <= 0) {
    return { ok: false, reason: "nothing_owed" };
  }
  if (amountCents > balanceOwedCents) {
    return { ok: false, reason: "overpayment" };
  }
  return { ok: true };
}

export function paymentBlockMessage(reason: PaymentBlock): string {
  if (reason === "zero_amount") return "Enter an amount first.";
  if (reason === "nothing_owed") return "Nothing is owed, so a payment cannot be recorded.";
  return "That amount is more than the balance owed.";
}

export function splitFullName(fullName: string): {
  firstName: string;
  lastName: string;
} {
  const trimmed = fullName.trim();
  if (!trimmed) return { firstName: "", lastName: "" };
  const index = trimmed.indexOf(" ");
  if (index < 0) return { firstName: trimmed, lastName: "" };
  return {
    firstName: trimmed.slice(0, index),
    lastName: trimmed.slice(index + 1).trim(),
  };
}

export function ledgerMethodFor(
  methodId: FlowMethodId,
): LedgerPaymentMethod {
  if (methodId === "cash" || methodId === "card") return methodId;
  return "other";
}

export function paymentNotesFor(
  methodId: FlowMethodId,
  otherNote = "",
): string | null {
  const extra = otherNote.trim();
  if (methodId === "other") return extra || "Other";
  if (methodId === "venmo" || methodId === "zelle" || methodId === "cashapp") {
    const label = FLOW_METHODS.find((row) => row.id === methodId)?.label ?? methodId;
    return extra ? `${label} · ${extra}` : label;
  }
  return extra || null;
}

export function displayMethodFor(methodId: FlowMethodId): PaymentMethod {
  return FLOW_METHOD_TO_PAYMENT[methodId];
}

export function formatUsdList(cents: number): string {
  const negative = cents < 0;
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100);
  const fraction = String(abs % 100).padStart(2, "0");
  return `${negative ? "-" : ""}${dollars.toLocaleString("en-US")}.${fraction}`;
}

export function formatUsdListMoney(cents: number): string {
  return `$${formatUsdList(cents)}`;
}

export function desktopZeroBalance(cents: number): boolean {
  return !Number.isInteger(cents) || cents <= 0;
}

export type BuiltReceiptInput = {
  receiptId: string;
  receiptCode?: string | null;
  paymentId: string;
  accountId: string;
  amountCents: number;
  method: PaymentMethod;
  paidAt: string;
  issuedBy: string;
  notes?: string | null;
  payerName: string;
  payerEmail?: string | null;
  planName?: string | null;
  balanceRemainingCents: number;
  allocations?: Receipt["payment"]["allocations"];
};

export function buildReceiptDocument(input: BuiltReceiptInput): Receipt {
  return {
    receipt_id: input.receiptId,
    receipt_code:
      formatReceiptCode(input.receiptCode || input.receiptId) ||
      formatReceiptCode(input.receiptId),
    payer_name: input.payerName,
    payer_email: input.payerEmail ?? null,
    plan_name: input.planName ?? null,
    balance_remaining_cents: input.balanceRemainingCents,
    gym_name: "Temple Underground",
    payment: {
      payment_id: input.paymentId,
      account_id: input.accountId,
      amount_cents: input.amountCents,
      method: input.method,
      paid_at: input.paidAt,
      issued_by: input.issuedBy,
      notes: input.notes ?? null,
      allocations: input.allocations ?? [],
    },
  };
}

export type BuiltInvoiceInput = {
  invoiceId: string;
  invoiceNumber: string;
  issuedAt: string;
  dueAt: string;
  totalCents: number;
  personName: string;
  personEmail?: string | null;
  planName?: string | null;
  accountName?: string | null;
  description?: string | null;
  status?: Invoice["status"];
};

export function buildInvoiceDocument(input: BuiltInvoiceInput): Invoice {
  const description = input.description?.trim() || DEFAULT_CHARGE_DESCRIPTION;
  return {
    invoice_id: input.invoiceId,
    invoice_number: formatInvoiceNumber(input.invoiceNumber) || input.invoiceNumber,
    issued_at: input.issuedAt,
    due_at: input.dueAt,
    status: input.status ?? "issued",
    gym_name: "Temple Underground",
    bill_to: {
      name: input.personName,
      email: input.personEmail ?? null,
      plan_name: input.planName ?? null,
      account_name: input.accountName ?? null,
    },
    line_items: [
      {
        description,
        quantity: 1,
        unit_amount_cents: input.totalCents,
        amount_cents: input.totalCents,
      },
    ],
    subtotal_cents: input.totalCents,
    discount_cents: 0,
    total_cents: input.totalCents,
    amount_paid_cents: 0,
    balance_due_cents: input.totalCents,
    notes: null,
  };
}

export function resultPersonLine(person: PayerPerson | null): string {
  return person ? payerDisplayName(person) : "";
}

export function centsFromRaw(raw: string): number {
  return parseAmountCents(raw);
}

export function methodLabel(methodId: FlowMethodId): string {
  return (
    FLOW_METHODS.find((row) => row.id === methodId)?.label ??
    paymentMethodLabel(displayMethodFor(methodId))
  );
}
