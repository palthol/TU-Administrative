import { adminFetch } from "./admin-api.ts";
import { formatBillingDate } from "./billing-docs/format.ts";
import { hasFromLoginFlag, redirectToLogin } from "./login-url.ts";
import {
  API_UNAVAILABLE_MESSAGE,
  errorMessage,
} from "./enrollment.ts";
import {
  splitFullName,
  type FlowMethodId,
  type LedgerPaymentMethod,
  ledgerMethodFor,
  paymentNotesFor,
} from "../components/billing/flow-logic.ts";
import type { PayerPerson } from "../components/billing/payer-search.ts";

export const BILLING_PEOPLE_PATH = "/api/admin/billing/people";
export const BILLING_CHARGES_PATH = "/api/admin/billing/charges";
export const BILLING_LEDGER_PAYMENTS_PATH = "/api/admin/billing/ledger/payments";
export const BILLING_INVOICES_PATH = "/api/admin/billing/invoices";
export const BILLING_CURRENT_PLAN_PATH =
  "/api/admin/billing/subscriptions/current";
export const BILLING_SUBSCRIPTIONS_PATH =
  "/api/admin/billing/subscriptions";

export const BILLING_DAY_RANGE_MESSAGE =
  "Billing day must be 1–31, or blank for calendar-month billing.";
export const NEXT_CHARGE_DATE_MESSAGE =
  "Next charge date must be a valid YYYY-MM-DD date.";

export type Connection = { apiBase: string; adminKey: string };

export type BillingResult<T> =
  | { kind: "ok"; value: T }
  | { kind: "unavailable" }
  | { kind: "blocked"; error: string; balanceOwedCents?: number }
  | { kind: "error"; error: string }
  | { kind: "aborted" };

export type LedgerPersonRow = {
  person_id: string;
  participant_id: string;
  full_name: string;
  email: string | null;
  cell_phone: string | null;
  balance_owed_cents: number;
  account_id: string | null;
};

export type LedgerCharge = {
  id: string;
  account_id: string | null;
  participant_id: string | null;
  amount_cents: number;
  outstanding_cents: number;
  due_at: string | null;
  status: string;
  description: string | null;
  notes: string | null;
  charge_kind: string | null;
  created_at: string | null;
};

export type LedgerInvoice = {
  id: string;
  invoice_number: string;
  account_id: string | null;
  participant_id: string | null;
  issued_at: string | null;
  sent_at: string | null;
  due_at: string | null;
  status: string;
  total_cents: number;
  notes: string | null;
  charge_ids: string[];
};

export type LedgerPayment = {
  id: string;
  account_id: string | null;
  amount_cents: number;
  method: string;
  status: string | null;
  paid_at: string | null;
  notes: string | null;
  created_at: string | null;
  allocations: Array<{ charge_id: string; amount_cents: number }>;
};

export type LedgerReceipt = {
  id: string;
  receipt_number: string | number | null;
  receipt_kind: string | null;
  payment_id: string | null;
  account_id: string | null;
  amount_cents: number;
  issued_at: string | null;
  issued_by: string | null;
};

export type PersonLedger = {
  person: {
    person_id: string;
    participant_id: string;
    full_name: string;
    email: string | null;
    cell_phone: string | null;
  };
  account: {
    account_id: string;
    role: string | null;
    status: string | null;
    primary_contact_name: string | null;
    primary_contact_email: string | null;
    primary_contact_phone: string | null;
  } | null;
  balance_owed_cents: number;
  open_charges: LedgerCharge[];
  invoices: LedgerInvoice[];
  payments: LedgerPayment[];
  receipts: LedgerReceipt[];
  plan_name: string | null;
  plan_price_cents: number | null;
  subscription_id: string | null;
  billing_day: number | null;
  next_charge_date: string | null;
};

export type SubscriptionSchedule = {
  id: string | null;
  billing_day: number | null;
  next_charge_date: string | null;
};

export type SubscriptionSchedulePatch = {
  billing_day: number | null;
  next_charge_date: string | null;
};

export type UpdatedSubscriptionSchedule = {
  subscription_id: string;
  account_id: string | null;
  participant_id: string | null;
  plan_definition_id: string | null;
  status: string | null;
  billing_day: number | null;
  next_charge_date: string | null;
  automatic_billing_starts_at: string | null;
};

export type RecordedPayment = {
  payment_id: string;
  receipt_id: string;
  account_id: string | null;
  participant_id: string;
  amount_cents: number;
  allocations: Array<{ charge_id: string; amount_cents: number }>;
  balance_owed_cents: number | null;
};

export type CreatedCharge = {
  id: string;
  account_id: string | null;
  participant_id: string | null;
  amount_cents: number;
  due_at: string | null;
  status: string;
  description: string | null;
  outstanding_cents: number;
};

export type CreatedInvoice = {
  invoice_id: string;
  invoice_number: string;
  account_id: string | null;
  participant_id: string;
  issued_at: string;
  sent_at: string | null;
  due_at: string | null;
  status: string;
  total_cents: number;
  charge_ids: string[];
};

export type InvoicePrint = {
  invoice: LedgerInvoice;
  person: PersonLedger["person"] | null;
  account: PersonLedger["account"];
  lines: Array<{
    charge_id: string;
    amount_cents: number;
    description: string | null;
    status: string | null;
    outstanding_cents: number | null;
  }>;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function asInteger(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value)) return value;
  if (typeof value === "string" && /^-?\d+$/.test(value.trim())) {
    return Number(value);
  }
  return null;
}

export function isValidIsoCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year &&
    utc.getUTCMonth() === month - 1 &&
    utc.getUTCDate() === day
  );
}

export function parseBillingDay(value: unknown): number | null {
  const day = asInteger(value);
  if (day == null || day < 1 || day > 31) return null;
  return day;
}

export function parseIsoCalendarDate(value: unknown): string | null {
  const text = asString(value);
  if (!text) return null;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(text);
  if (!match || !isValidIsoCalendarDate(match[1])) return null;
  return match[1];
}

export function parseBillingDayInput(
  raw: string,
): { ok: true; value: number | null } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: null };
  if (!/^-?\d+$/.test(trimmed)) {
    return { ok: false, error: BILLING_DAY_RANGE_MESSAGE };
  }
  const day = Number(trimmed);
  if (day < 1 || day > 31) {
    return { ok: false, error: BILLING_DAY_RANGE_MESSAGE };
  }
  return { ok: true, value: day };
}

export function parseNextChargeDateInput(
  raw: string,
): { ok: true; value: string | null } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: null };
  if (!isValidIsoCalendarDate(trimmed)) {
    return { ok: false, error: NEXT_CHARGE_DATE_MESSAGE };
  }
  return { ok: true, value: trimmed };
}

export function parseSubscriptionSchedule(raw: unknown): SubscriptionSchedule {
  const payload = asRecord(raw);
  if (!payload) {
    return { id: null, billing_day: null, next_charge_date: null };
  }
  const nested = asRecord(payload.subscription);
  return {
    id:
      asString(payload.id) ||
      asString(payload.subscription_id) ||
      asString(nested?.id) ||
      asString(nested?.subscription_id),
    billing_day:
      parseBillingDay(payload.billing_day) ??
      parseBillingDay(nested?.billing_day),
    next_charge_date:
      parseIsoCalendarDate(payload.next_charge_date) ??
      parseIsoCalendarDate(nested?.next_charge_date),
  };
}

export function subscriptionScheduleBody(
  input: SubscriptionSchedulePatch,
): SubscriptionSchedulePatch {
  return {
    billing_day: input.billing_day,
    next_charge_date: input.next_charge_date,
  };
}

export function ordinalDay(day: number): string {
  const teen = day % 100;
  if (teen >= 11 && teen <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

export function formatSubscriptionSchedule(
  billingDay: number | null,
  nextChargeDate: string | null,
): string {
  const cadence =
    billingDay == null
      ? "Calendar month"
      : `Bills on the ${ordinalDay(billingDay)}`;
  const next = nextChargeDate ? formatBillingDate(nextChargeDate) : "";
  return next ? `${next} · ${cadence}` : cadence;
}

function peoplePath(offset: number, limit = 100): string {
  const params = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
  });
  return `${BILLING_PEOPLE_PATH}?${params.toString()}`;
}

function ledgerPath(personId: string): string {
  return `${BILLING_PEOPLE_PATH}/${encodeURIComponent(personId)}/ledger`;
}

function invoicePath(invoiceId: string): string {
  return `${BILLING_INVOICES_PATH}/${encodeURIComponent(invoiceId)}`;
}

export function invoiceMarkSentPath(invoiceId: string): string {
  return `${invoicePath(invoiceId)}/mark-sent`;
}

export function subscriptionPath(subscriptionId: string): string {
  return `${BILLING_SUBSCRIPTIONS_PATH}/${encodeURIComponent(subscriptionId)}`;
}

function noteUnauthorized(adminKey: string): string {
  if (adminKey.trim()) {
    globalThis.window?.dispatchEvent(new Event("operator-session-expired"));
    return "Session expired. Unlock again.";
  }
  if (hasFromLoginFlag(globalThis.location?.href ?? "")) {
    return "Signed in, but this app could not load your session. Try signing in again.";
  }
  const returnTo = globalThis.location?.href ?? "";
  if (returnTo) redirectToLogin(returnTo);
  return "Unauthorized.";
}

function classifyFailure(
  status: number,
  data: unknown,
  adminKey: string,
): Exclude<BillingResult<never>, { kind: "ok"; value: never }> {
  const payload = asRecord(data);
  const errorKey = asString(payload?.error);
  if (status === 401) return { kind: "error", error: noteUnauthorized(adminKey) };
  if (status === 403) {
    return {
      kind: "error",
      error: "Your staff role cannot access this information.",
    };
  }
  if (status === 409 && errorKey === "invoice_already_void") {
    return { kind: "error", error: "This invoice is already void." };
  }
  if (status === 400 && errorKey === "invalid_sent_at") {
    return { kind: "error", error: "That send date is not valid." };
  }
  if (status === 400 && errorKey === "invalid_billing_day") {
    return { kind: "error", error: BILLING_DAY_RANGE_MESSAGE };
  }
  if (status === 400 && errorKey === "invalid_next_charge_date") {
    return { kind: "error", error: NEXT_CHARGE_DATE_MESSAGE };
  }
  if (status === 400 && errorKey === "no_updates") {
    return {
      kind: "error",
      error: "Enter a billing day or next charge date to save.",
    };
  }
  if (status === 400 && errorKey === "invalid_subscription_id") {
    return { kind: "error", error: "That subscription could not be updated." };
  }
  if (status === 404 && errorKey === "invoice_not_found") {
    return { kind: "error", error: "Invoice not found." };
  }
  if (status === 404 && errorKey === "subscription_not_found") {
    return { kind: "error", error: "Subscription not found." };
  }
  if (status === 0 || status === 404 || status === 501 || status === 503) {
    return { kind: "unavailable" };
  }
  if (
    status === 409 &&
    (errorKey === "nothing_owed" || errorKey === "overpayment_not_allowed")
  ) {
    return {
      kind: "blocked",
      error:
        errorKey === "nothing_owed"
          ? "Nothing is owed, so a payment cannot be recorded."
          : "That amount is more than the balance owed.",
      balanceOwedCents: asInteger(payload?.balance_owed_cents) ?? undefined,
    };
  }
  return {
    kind: "error",
    error: errorMessage(data, `HTTP ${status}`),
  };
}

async function billingFetch<T>(
  connection: Connection,
  path: string,
  options: {
    method?: string;
    json?: unknown;
    signal?: AbortSignal;
    map: (data: unknown) => T | null;
    incomplete: string;
  },
): Promise<BillingResult<T>> {
  if (options.signal?.aborted) return { kind: "aborted" };
  try {
    const timed = AbortSignal.timeout(15000);
    const { ok, status, data } = await adminFetch(
      connection.apiBase,
      connection.adminKey,
      path,
      {
        method: options.method,
        json: options.json,
        signal: options.signal
          ? AbortSignal.any([options.signal, timed])
          : timed,
      },
    );
    if (options.signal?.aborted) return { kind: "aborted" };
    const payload = asRecord(data);
    if (!ok || payload?.ok === false) {
      return classifyFailure(status, data, connection.adminKey);
    }
    const value = options.map(data);
    if (value == null) return { kind: "error", error: options.incomplete };
    return { kind: "ok", value };
  } catch (error) {
    if (options.signal?.aborted) return { kind: "aborted" };
    if (error instanceof Error && error.name === "AbortError") {
      return { kind: "aborted" };
    }
    if (error instanceof Error && error.name === "TimeoutError") {
      return { kind: "unavailable" };
    }
    return { kind: "unavailable" };
  }
}

export function parseLedgerPersonRow(raw: unknown): LedgerPersonRow | null {
  const row = asRecord(raw);
  if (!row) return null;
  const personId =
    asString(row.person_id) || asString(row.participant_id);
  if (!personId) return null;
  const fullName = asString(row.full_name) ?? "";
  return {
    person_id: personId,
    participant_id: asString(row.participant_id) || personId,
    full_name: fullName,
    email: asString(row.email),
    cell_phone: asString(row.cell_phone),
    balance_owed_cents: asInteger(row.balance_owed_cents) ?? 0,
    account_id: asString(row.account_id),
  };
}

export function payerFromLedgerRow(row: LedgerPersonRow): PayerPerson {
  const names = splitFullName(row.full_name);
  return {
    id: row.person_id,
    firstName: names.firstName,
    lastName: names.lastName,
    plan: null,
    balanceOwedCents: row.balance_owed_cents,
    accountId: row.account_id,
    accountName: null,
  };
}

function parseCharge(raw: unknown): LedgerCharge | null {
  const row = asRecord(raw);
  if (!row) return null;
  const id = asString(row.id);
  const amount = asInteger(row.amount_cents);
  if (!id || amount == null) return null;
  return {
    id,
    account_id: asString(row.account_id),
    participant_id: asString(row.participant_id),
    amount_cents: amount,
    outstanding_cents: asInteger(row.outstanding_cents) ?? amount,
    due_at: asString(row.due_at),
    status: asString(row.status) ?? "open",
    description: asString(row.description) || asString(row.notes),
    notes: asString(row.notes),
    charge_kind: asString(row.charge_kind),
    created_at: asString(row.created_at),
  };
}

export function parseLedgerInvoice(raw: unknown): LedgerInvoice | null {
  const row = asRecord(raw);
  if (!row) return null;
  const id = asString(row.id) || asString(row.invoice_id);
  const number = asString(row.invoice_number);
  const total = asInteger(row.total_cents);
  if (!id || !number || total == null) return null;
  const chargeIds = Array.isArray(row.charge_ids)
    ? row.charge_ids.map(asString).filter((value): value is string => Boolean(value))
    : [];
  return {
    id,
    invoice_number: number,
    account_id: asString(row.account_id),
    participant_id: asString(row.participant_id),
    issued_at: asString(row.issued_at),
    sent_at: asString(row.sent_at),
    due_at: asString(row.due_at),
    status: asString(row.status) ?? "issued",
    total_cents: total,
    notes: asString(row.notes),
    charge_ids: chargeIds,
  };
}

function parsePayment(raw: unknown): LedgerPayment | null {
  const row = asRecord(raw);
  if (!row) return null;
  const id = asString(row.id);
  const amount = asInteger(row.amount_cents);
  if (!id || amount == null) return null;
  const allocations = Array.isArray(row.allocations)
    ? row.allocations
        .map((item) => {
          const alloc = asRecord(item);
          if (!alloc) return null;
          const chargeId = asString(alloc.charge_id);
          const cents = asInteger(alloc.amount_cents);
          if (!chargeId || cents == null) return null;
          return { charge_id: chargeId, amount_cents: cents };
        })
        .filter((item): item is { charge_id: string; amount_cents: number } =>
          Boolean(item),
        )
    : [];
  return {
    id,
    account_id: asString(row.account_id),
    amount_cents: amount,
    method: asString(row.method) ?? "other",
    status: asString(row.status),
    paid_at: asString(row.paid_at),
    notes: asString(row.notes),
    created_at: asString(row.created_at),
    allocations,
  };
}

function parseReceipt(raw: unknown): LedgerReceipt | null {
  const row = asRecord(raw);
  if (!row) return null;
  const id = asString(row.id);
  const amount = asInteger(row.amount_cents);
  if (!id || amount == null) return null;
  const receiptNumber =
    typeof row.receipt_number === "number" || typeof row.receipt_number === "string"
      ? row.receipt_number
      : null;
  return {
    id,
    receipt_number: receiptNumber,
    receipt_kind: asString(row.receipt_kind),
    payment_id: asString(row.payment_id),
    account_id: asString(row.account_id),
    amount_cents: amount,
    issued_at: asString(row.issued_at),
    issued_by: asString(row.issued_by),
  };
}

function parseAccount(raw: unknown): PersonLedger["account"] {
  const row = asRecord(raw);
  if (!row) return null;
  const accountId = asString(row.account_id) || asString(row.id);
  if (!accountId) return null;
  return {
    account_id: accountId,
    role: asString(row.role),
    status: asString(row.status),
    primary_contact_name: asString(row.primary_contact_name),
    primary_contact_email: asString(row.primary_contact_email),
    primary_contact_phone: asString(row.primary_contact_phone),
  };
}

export function parsePersonLedger(raw: unknown): PersonLedger | null {
  const payload = asRecord(raw);
  if (!payload) return null;
  const person = asRecord(payload.person);
  const personId =
    asString(person?.person_id) || asString(person?.participant_id);
  const fullName = asString(person?.full_name);
  if (!personId || !fullName) return null;
  const openCharges = Array.isArray(payload.open_charges)
    ? payload.open_charges
        .map(parseCharge)
        .filter((row): row is LedgerCharge => Boolean(row))
    : [];
  const invoices = Array.isArray(payload.invoices)
    ? payload.invoices
        .map(parseLedgerInvoice)
        .filter((row): row is LedgerInvoice => Boolean(row))
    : [];
  const payments = Array.isArray(payload.payments)
    ? payload.payments
        .map(parsePayment)
        .filter((row): row is LedgerPayment => Boolean(row))
    : [];
  const receipts = Array.isArray(payload.receipts)
    ? payload.receipts
        .map(parseReceipt)
        .filter((row): row is LedgerReceipt => Boolean(row))
    : [];
  return {
    person: {
      person_id: personId,
      participant_id: asString(person?.participant_id) || personId,
      full_name: fullName,
      email: asString(person?.email),
      cell_phone: asString(person?.cell_phone),
    },
    account: parseAccount(payload.account),
    balance_owed_cents: asInteger(payload.balance_owed_cents) ?? 0,
    open_charges: openCharges,
    invoices,
    payments,
    receipts,
    plan_name: null,
    plan_price_cents: null,
    subscription_id: null,
    billing_day: null,
    next_charge_date: null,
  };
}

export async function listBillingPeople(
  connection: Connection,
  signal?: AbortSignal,
): Promise<BillingResult<PayerPerson[]>> {
  const people: PayerPerson[] = [];
  for (let page = 0; page < 20; page += 1) {
    const offset = page * 100;
    const result = await billingFetch<LedgerPersonRow[]>(
      connection,
      peoplePath(offset),
      {
        signal,
        incomplete: "The billing people response was incomplete.",
        map: (data) => {
          const payload = asRecord(data);
          if (!Array.isArray(payload?.rows)) return [];
          return payload.rows
            .map(parseLedgerPersonRow)
            .filter((row): row is LedgerPersonRow => Boolean(row));
        },
      },
    );
    if (result.kind !== "ok") return result;
    people.push(...result.value.map(payerFromLedgerRow));
    if (result.value.length < 100) break;
  }
  return { kind: "ok", value: people };
}

export async function fetchPersonLedger(
  connection: Connection,
  personId: string,
  signal?: AbortSignal,
): Promise<BillingResult<PersonLedger>> {
  const ledger = await billingFetch<PersonLedger>(
    connection,
    ledgerPath(personId),
    {
      signal,
      incomplete: "The person ledger response was incomplete.",
      map: parsePersonLedger,
    },
  );
  if (ledger.kind !== "ok") return ledger;
  const plan = await billingFetch<{
    name: string | null;
    price_cents: number | null;
    subscription_id: string | null;
    billing_day: number | null;
    next_charge_date: string | null;
  }>(
    connection,
    `${BILLING_CURRENT_PLAN_PATH}?participant_id=${encodeURIComponent(personId)}`,
    {
      signal,
      incomplete: "The current plan response was incomplete.",
      map: (data) => {
        const payload = asRecord(data);
        const planRow = asRecord(payload?.plan);
        const schedule = parseSubscriptionSchedule(payload);
        return {
          name: planRow ? asString(planRow.name) : null,
          price_cents: planRow ? asInteger(planRow.price_cents) : null,
          subscription_id: schedule.id,
          billing_day: schedule.billing_day,
          next_charge_date: schedule.next_charge_date,
        };
      },
    },
  );
  if (plan.kind === "ok") {
    return {
      kind: "ok",
      value: {
        ...ledger.value,
        plan_name: plan.value.name,
        plan_price_cents: plan.value.price_cents,
        subscription_id: plan.value.subscription_id,
        billing_day: plan.value.billing_day,
        next_charge_date: plan.value.next_charge_date,
      },
    };
  }
  return ledger;
}

export function recordPaymentBody(input: {
  personId: string;
  accountId?: string | null;
  amountCents: number;
  methodId: FlowMethodId;
  issuedBy: string;
  otherNote?: string;
  idempotencyKey?: string;
}): {
  person_id: string;
  account_id?: string;
  amount_cents: number;
  method: LedgerPaymentMethod;
  issued_by: string;
  notes?: string;
  idempotency_key?: string;
} {
  const notes = paymentNotesFor(input.methodId, input.otherNote);
  const body: ReturnType<typeof recordPaymentBody> = {
    person_id: input.personId,
    amount_cents: input.amountCents,
    method: ledgerMethodFor(input.methodId),
    issued_by: input.issuedBy,
  };
  if (input.accountId) body.account_id = input.accountId;
  if (notes) body.notes = notes;
  if (input.idempotencyKey) body.idempotency_key = input.idempotencyKey;
  return body;
}

export async function recordLedgerPayment(
  connection: Connection,
  input: Parameters<typeof recordPaymentBody>[0],
  signal?: AbortSignal,
): Promise<BillingResult<RecordedPayment>> {
  return billingFetch(connection, BILLING_LEDGER_PAYMENTS_PATH, {
    method: "POST",
    json: recordPaymentBody(input),
    signal,
    incomplete: "The payment was recorded, but the response was incomplete.",
    map: (data) => {
      const payload = asRecord(data);
      const paymentId = asString(payload?.payment_id);
      const receiptId = asString(payload?.receipt_id);
      const amount = asInteger(payload?.amount_cents);
      const participantId = asString(payload?.participant_id) || input.personId;
      if (!paymentId || !receiptId || amount == null) return null;
      const allocations = Array.isArray(payload?.allocations)
        ? payload.allocations
            .map((item) => {
              const row = asRecord(item);
              const chargeId = asString(row?.charge_id);
              const cents = asInteger(row?.amount_cents);
              if (!chargeId || cents == null) return null;
              return { charge_id: chargeId, amount_cents: cents };
            })
            .filter(
              (row): row is { charge_id: string; amount_cents: number } =>
                Boolean(row),
            )
        : [];
      return {
        payment_id: paymentId,
        receipt_id: receiptId,
        account_id: asString(payload?.account_id) ?? input.accountId ?? null,
        participant_id: participantId,
        amount_cents: amount,
        allocations,
        balance_owed_cents: asInteger(payload?.balance_owed_cents),
      };
    },
  });
}

export function createChargeBody(input: {
  personId: string;
  accountId?: string | null;
  amountCents: number;
  description: string;
  dueAt: string;
}): {
  person_id: string;
  account_id?: string;
  amount_cents: number;
  description: string;
  due_at: string;
} {
  const body: ReturnType<typeof createChargeBody> = {
    person_id: input.personId,
    amount_cents: input.amountCents,
    description: input.description,
    due_at: input.dueAt,
  };
  if (input.accountId) body.account_id = input.accountId;
  return body;
}

export async function createManualCharge(
  connection: Connection,
  input: Parameters<typeof createChargeBody>[0],
  signal?: AbortSignal,
): Promise<BillingResult<CreatedCharge>> {
  return billingFetch(connection, BILLING_CHARGES_PATH, {
    method: "POST",
    json: createChargeBody(input),
    signal,
    incomplete: "The charge was created, but the response was incomplete.",
    map: (data) => {
      const payload = asRecord(data);
      const charge = parseCharge(payload?.charge);
      return charge;
    },
  });
}

export function createInvoiceBody(input: {
  personId: string;
  accountId?: string | null;
  dueAt?: string | null;
  chargeIds?: string[];
  createdBy?: string;
}): {
  person_id: string;
  account_id?: string;
  due_at?: string;
  charge_ids?: string[];
  created_by?: string;
} {
  const body: ReturnType<typeof createInvoiceBody> = {
    person_id: input.personId,
  };
  if (input.accountId) body.account_id = input.accountId;
  if (input.dueAt) body.due_at = input.dueAt;
  if (input.chargeIds?.length) body.charge_ids = input.chargeIds;
  if (input.createdBy) body.created_by = input.createdBy;
  return body;
}

export async function createNumberedInvoice(
  connection: Connection,
  input: Parameters<typeof createInvoiceBody>[0],
  signal?: AbortSignal,
): Promise<BillingResult<CreatedInvoice>> {
  return billingFetch(connection, BILLING_INVOICES_PATH, {
    method: "POST",
    json: createInvoiceBody(input),
    signal,
    incomplete: "The invoice was created, but the response was incomplete.",
    map: (data) => {
      const payload = asRecord(data);
      const invoiceId = asString(payload?.invoice_id);
      const number = asString(payload?.invoice_number);
      const participantId = asString(payload?.participant_id) || input.personId;
      const total = asInteger(payload?.total_cents);
      const issuedAt = asString(payload?.issued_at);
      if (!invoiceId || !number || total == null || !issuedAt) return null;
      const chargeIds = Array.isArray(payload?.charge_ids)
        ? payload.charge_ids
            .map(asString)
            .filter((value): value is string => Boolean(value))
        : input.chargeIds ?? [];
      return {
        invoice_id: invoiceId,
        invoice_number: number,
        account_id: asString(payload?.account_id) ?? input.accountId ?? null,
        participant_id: participantId,
        issued_at: issuedAt,
        sent_at: asString(payload?.sent_at),
        due_at: asString(payload?.due_at) ?? input.dueAt ?? null,
        status: asString(payload?.status) ?? "issued",
        total_cents: total,
        charge_ids: chargeIds,
      };
    },
  });
}

export function applyLedgerInvoiceUpdate(
  ledger: PersonLedger,
  invoice: LedgerInvoice,
): PersonLedger {
  return {
    ...ledger,
    invoices: ledger.invoices.map((row) =>
      row.id === invoice.id ? { ...row, ...invoice } : row,
    ),
  };
}

export async function markInvoiceSent(
  connection: Connection,
  invoiceId: string,
  sentAt?: string | null,
  signal?: AbortSignal,
): Promise<BillingResult<LedgerInvoice>> {
  return billingFetch(connection, invoiceMarkSentPath(invoiceId), {
    method: "POST",
    json: sentAt ? { sent_at: sentAt } : {},
    signal,
    incomplete: "The invoice was marked sent, but the response was incomplete.",
    map: (data) => {
      const payload = asRecord(data);
      return parseLedgerInvoice(payload?.invoice) ?? parseLedgerInvoice(payload);
    },
  });
}

export function parseUpdatedSubscriptionSchedule(
  raw: unknown,
): UpdatedSubscriptionSchedule | null {
  const payload = asRecord(raw);
  if (!payload) return null;
  const subscriptionId =
    asString(payload.subscription_id) || asString(payload.id);
  if (!subscriptionId) return null;
  return {
    subscription_id: subscriptionId,
    account_id: asString(payload.account_id),
    participant_id: asString(payload.participant_id),
    plan_definition_id: asString(payload.plan_definition_id),
    status: asString(payload.status),
    billing_day: parseBillingDay(payload.billing_day),
    next_charge_date: parseIsoCalendarDate(payload.next_charge_date),
    automatic_billing_starts_at: asString(payload.automatic_billing_starts_at),
  };
}

export function applyLedgerScheduleUpdate(
  ledger: PersonLedger,
  schedule: {
    subscription_id?: string | null;
    billing_day: number | null;
    next_charge_date: string | null;
  },
): PersonLedger {
  return {
    ...ledger,
    subscription_id: schedule.subscription_id ?? ledger.subscription_id,
    billing_day: schedule.billing_day,
    next_charge_date: schedule.next_charge_date,
  };
}

export async function updateSubscriptionSchedule(
  connection: Connection,
  subscriptionId: string,
  input: SubscriptionSchedulePatch,
  signal?: AbortSignal,
): Promise<BillingResult<UpdatedSubscriptionSchedule>> {
  return billingFetch(connection, subscriptionPath(subscriptionId), {
    method: "PATCH",
    json: subscriptionScheduleBody(input),
    signal,
    incomplete: "The billing schedule was saved, but the response was incomplete.",
    map: parseUpdatedSubscriptionSchedule,
  });
}

export async function fetchInvoicePrint(
  connection: Connection,
  invoiceId: string,
  signal?: AbortSignal,
): Promise<BillingResult<InvoicePrint>> {
  return billingFetch(connection, invoicePath(invoiceId), {
    signal,
    incomplete: "The invoice print payload was incomplete.",
    map: (data) => {
      const payload = asRecord(data);
      const invoice = parseLedgerInvoice(payload?.invoice);
      if (!invoice) return null;
      const personRow = asRecord(payload?.person);
      const personId =
        asString(personRow?.person_id) || asString(personRow?.participant_id);
      return {
        invoice,
        person: personId
          ? {
              person_id: personId,
              participant_id: asString(personRow?.participant_id) || personId,
              full_name: asString(personRow?.full_name) ?? "",
              email: asString(personRow?.email),
              cell_phone: asString(personRow?.cell_phone),
            }
          : null,
        account: parseAccount(payload?.account),
        lines: Array.isArray(payload?.lines)
          ? payload.lines
              .map((item) => {
                const row = asRecord(item);
                const chargeId = asString(row?.charge_id);
                const amount = asInteger(row?.amount_cents);
                if (!chargeId || amount == null) return null;
                return {
                  charge_id: chargeId,
                  amount_cents: amount,
                  description: asString(row?.description),
                  status: asString(row?.status),
                  outstanding_cents: asInteger(row?.outstanding_cents),
                };
              })
              .filter(
                (
                  row,
                ): row is {
                  charge_id: string;
                  amount_cents: number;
                  description: string | null;
                  status: string | null;
                  outstanding_cents: number | null;
                } => Boolean(row),
              )
          : [],
      };
    },
  });
}

export function unavailableMessage(): string {
  return API_UNAVAILABLE_MESSAGE;
}

export function resultMessage(
  result: { kind: string; error?: string },
  fallback: string,
): string {
  if (result.kind === "unavailable") return API_UNAVAILABLE_MESSAGE;
  if (result.kind === "blocked" || result.kind === "error" || result.kind === "conflict") {
    return result.error || fallback;
  }
  if (result.kind === "aborted") return fallback;
  return fallback;
}
