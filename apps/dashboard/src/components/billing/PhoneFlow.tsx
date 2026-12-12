import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, useReducedMotion } from "motion/react";
import { localDate } from "../../lib/operator.ts";
import {
  formatBillingDate,
  formatInvoiceNumber,
  formatReceiptCode,
} from "../../lib/billing-docs/format.ts";
import type { Invoice, Receipt } from "../../lib/billing-docs/types.ts";
import {
  applyAmountKey,
  applyAmountSubmit,
  eventToAmountKey,
  isTypingTarget,
  isZeroAmount,
  parseAmountCents,
  type AmountKey,
} from "./amount-input.ts";
import {
  AmountDisplay,
  AmountKeypadPad,
  AmountPathActions,
} from "./AmountKeypad.tsx";
import { BillingResult } from "./BillingResult.tsx";
import {
  amountKicker,
  amountVariantFor,
  backStep,
  buildInvoiceDocument,
  buildReceiptDocument,
  chargeButtonLabel,
  chargeDescriptionFor,
  choosePath,
  defaultChargeDueAt,
  displayMethodFor,
  finalizeAmountRaw,
  isIsoDate,
  leftControl,
  methodLabel,
  paymentBlockMessage,
  paymentRecordGate,
  progressFor,
  recordButtonLabel,
  stepAfterAmount,
  stepIndexLabel,
  type BillingPath,
  type BillingStep,
  type FlowMethodId,
} from "./flow-logic.ts";
import { MethodList } from "./MethodList.tsx";
import { PayerPicker } from "./PayerPicker.tsx";
import { AtlasTopBar, DockedButton, ProgressLine, StepFrame } from "./atlas-ui.tsx";
import {
  createPayerAccount,
  withCreatedAccount,
} from "./create-payer-account.ts";
import { payerDisplayName, type PayerPerson } from "./payer-search.ts";
import type {
  BillingResult as ApiResult,
  Connection,
  CreatedInvoice,
  PersonLedger,
  RecordedPayment,
} from "../../lib/billing-ledger.ts";
import {
  createManualCharge,
  createNumberedInvoice,
  recordLedgerPayment,
  resultMessage,
} from "../../lib/billing-ledger.ts";
import { atlasInvoiceStatus, invoiceStatusLabel } from "./invoice-status.ts";

export type PhoneFlowSubmitters = {
  recordPayment: (input: {
    person: PayerPerson;
    amountCents: number;
    methodId: FlowMethodId;
    otherNote: string;
  }) => Promise<
    ApiResult<{
      payment: RecordedPayment;
      receipt: Receipt;
    }>
  >;
  createCharge: (input: {
    person: PayerPerson;
    amountCents: number;
    dueAt: string;
    description: string;
  }) => Promise<ApiResult<{ invoice: Invoice; created: CreatedInvoice }>>;
};

export type PhoneFlowProps = {
  people: PayerPerson[];
  recentIds?: string[];
  connection?: Connection | null;
  issuedBy: string;
  submitters?: PhoneFlowSubmitters;
  initialPerson?: PayerPerson | null;
  initialPath?: BillingPath | null;
  onClose?: () => void;
  onComplete?: () => void;
  onCreateAccount?: (person: PayerPerson) => void | Promise<void>;
  onPeopleChange?: (people: PayerPerson[]) => void;
};

function liveSubmitters(
  connection: Connection,
  issuedBy: string,
): PhoneFlowSubmitters {
  return {
    async recordPayment({ person, amountCents, methodId, otherNote }) {
      const recorded = await recordLedgerPayment(connection, {
        personId: person.id,
        accountId: person.accountId,
        amountCents,
        methodId,
        issuedBy,
        otherNote,
        idempotencyKey:
          globalThis.crypto?.randomUUID?.() ?? `pay-${Date.now()}`,
      });
      if (recorded.kind !== "ok") return recorded;
      const receipt = buildReceiptDocument({
        receiptId: recorded.value.receipt_id,
        paymentId: recorded.value.payment_id,
        accountId: recorded.value.account_id ?? person.accountId ?? person.id,
        amountCents: recorded.value.amount_cents,
        method: displayMethodFor(methodId),
        paidAt: new Date().toISOString(),
        issuedBy,
        notes: otherNote.trim() || null,
        payerName: payerDisplayName(person),
        planName: person.plan,
        balanceRemainingCents: recorded.value.balance_owed_cents ?? 0,
        allocations: recorded.value.allocations.map((row) => ({
          charge_id: row.charge_id,
          amount_cents: row.amount_cents,
        })),
      });
      return { kind: "ok", value: { payment: recorded.value, receipt } };
    },
    async createCharge({ person, amountCents, dueAt, description }) {
      const charge = await createManualCharge(connection, {
        personId: person.id,
        accountId: person.accountId,
        amountCents,
        description,
        dueAt,
      });
      if (charge.kind !== "ok") return charge;
      const invoice = await createNumberedInvoice(connection, {
        personId: person.id,
        accountId: person.accountId,
        dueAt,
        chargeIds: [charge.value.id],
        createdBy: issuedBy,
      });
      if (invoice.kind !== "ok") return invoice;
      return {
        kind: "ok",
        value: {
          created: invoice.value,
          invoice: buildInvoiceDocument({
            invoiceId: invoice.value.invoice_id,
            invoiceNumber: invoice.value.invoice_number,
            issuedAt: invoice.value.issued_at,
            dueAt: invoice.value.due_at || dueAt,
            totalCents: invoice.value.total_cents,
            personName: payerDisplayName(person),
            planName: person.plan,
            accountName: person.accountName,
            description,
            status: atlasInvoiceStatus(invoice.value.status),
          }),
        },
      };
    },
  };
}

export function PhoneFlow({
  people,
  recentIds = [],
  connection = null,
  issuedBy,
  submitters,
  initialPerson = null,
  initialPath = null,
  onClose,
  onComplete,
  onCreateAccount,
  onPeopleChange,
}: PhoneFlowProps) {
  const reduced = useReducedMotion();
  const api = useMemo(
    () => submitters ?? (connection ? liveSubmitters(connection, issuedBy) : null),
    [connection, issuedBy, submitters],
  );
  const [raw, setRaw] = useState("");
  const [shakeToken, setShakeToken] = useState(0);
  const [step, setStep] = useState<BillingStep>("amount");
  const [path, setPath] = useState<BillingPath | null>(initialPath);
  const [dir, setDir] = useState(1);
  const [query, setQuery] = useState("");
  const [person, setPerson] = useState<PayerPerson | null>(initialPerson);
  const [methodId, setMethodId] = useState<FlowMethodId | null>(null);
  const [otherNote, setOtherNote] = useState("");
  const [dueAt, setDueAt] = useState(defaultChargeDueAt());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creatingId, setCreatingId] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [creatingAccountError, setCreatingAccountError] = useState<string | null>(
    null,
  );
  const cents = parseAmountCents(raw);
  const skipWho = Boolean(initialPerson);

  const reject = useCallback(() => {
    setShakeToken((n) => n + 1);
  }, []);

  const go = useCallback((next: BillingStep, direction: number) => {
    setDir(direction);
    setStep(next);
    setError(null);
  }, []);

  const handleKey = useCallback(
    (key: AmountKey) => {
      const result = applyAmountKey(raw, key);
      if (!result.ok) {
        reject();
        return;
      }
      setRaw(result.raw);
    },
    [raw, reject],
  );

  useEffect(() => {
    if (step !== "amount") return;
    function onKeyDown(event: KeyboardEvent) {
      if (isTypingTarget(event.target)) return;
      const key = eventToAmountKey(event);
      if (!key) return;
      event.preventDefault();
      handleKey(key);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleKey, step]);

  function leaveAmount(action: "record" | "owed") {
    const submitted = applyAmountSubmit(raw);
    if (!submitted.ok) {
      reject();
      return;
    }
    const nextPath = choosePath(action);
    setPath(nextPath);
    setRaw(finalizeAmountRaw(submitted.raw));
    setPerson(initialPerson);
    setMethodId(null);
    setOtherNote("");
    setDueAt(defaultChargeDueAt());
    setReceipt(null);
    setInvoice(null);
    if (skipWho && initialPerson) {
      if (nextPath === "pay") go("method", 1);
      else go("who", 1);
      return;
    }
    go(stepAfterAmount(), 1);
  }

  async function submitPayment(selected: PayerPerson, method: FlowMethodId) {
    if (!api || !path) return;
    const gate = paymentRecordGate(cents, selected.balanceOwedCents);
    if (!gate.ok) {
      reject();
      setError(paymentBlockMessage(gate.reason));
      return;
    }
    setBusy(true);
    setError(null);
    const result = await api.recordPayment({
      person: selected,
      amountCents: cents,
      methodId: method,
      otherNote,
    });
    setBusy(false);
    if (result.kind !== "ok") {
      if (result.kind === "blocked") {
        reject();
        setError(result.error);
        return;
      }
      setError(resultMessage(result, "Unable to record the payment."));
      return;
    }
    setReceipt(result.value.receipt);
    go("result", 1);
    onComplete?.();
  }

  async function submitCharge(selected: PayerPerson) {
    if (!api) return;
    const due = isIsoDate(dueAt) ? dueAt : defaultChargeDueAt();
    setBusy(true);
    setError(null);
    const result = await api.createCharge({
      person: selected,
      amountCents: cents,
      dueAt: due,
      description: chargeDescriptionFor(selected),
    });
    setBusy(false);
    if (result.kind !== "ok") {
      setError(resultMessage(result, "Unable to create the charge."));
      return;
    }
    setInvoice(result.value.invoice);
    go("result", 1);
    onComplete?.();
  }

  function onPickPerson(next: PayerPerson) {
    setPerson(next);
    if (path === "pay") go("method", 1);
  }

  async function createAccount(target: PayerPerson) {
    if (!connection) {
      await onCreateAccount?.(target);
      return;
    }
    setCreatingAccountError(null);
    setCreatingId(target.id);
    const created = await createPayerAccount(connection, target);
    setCreatingId(null);
    if (created.kind !== "ok") {
      setCreatingAccountError(
        resultMessage(created, "Unable to create a billing account."),
      );
      return;
    }
    const next = withCreatedAccount(target, created.value);
    onPeopleChange?.(
      people.map((row) => (row.id === next.id ? next : row)),
    );
  }

  function resetToAmount() {
    setStep("amount");
    setPath(initialPath);
    setPerson(initialPerson);
    setMethodId(null);
    setOtherNote("");
    setRaw("");
    setReceipt(null);
    setInvoice(null);
    setError(null);
    setDir(-1);
  }

  const kicker = amountKicker(step, path);
  const displayVariant = amountVariantFor(step);

  return (
    <section className="billing-atlas relative flex h-full min-h-0 flex-col overflow-hidden bg-cellar text-bone">
      <h1 className="visually-hidden">Billing</h1>
      <AtlasTopBar
        left={leftControl(step)}
        index={stepIndexLabel(step)}
        onLeft={() => {
          if (step === "amount") {
            onClose?.();
            return;
          }
          const next = backStep(step, path ?? "pay");
          go(next, -1);
        }}
      />
      <ProgressLine progress={progressFor(step)} />
      <div className="px-6 pt-6">
        <AmountDisplay
          raw={raw}
          variant={displayVariant}
          kicker={kicker}
          kickerMark={
            step === "result"
              ? path === "pay"
                ? "check"
                : "diamond"
              : null
          }
          shakeToken={shakeToken}
        />
      </div>
      {error ? (
        <p className="px-6 pt-3 font-atlas text-sm text-bone" role="alert">
          {error}
        </p>
      ) : null}
      <div className="flex min-h-0 flex-1 flex-col">
        <AnimatePresence mode="wait" custom={dir} initial={false}>
          {step === "amount" ? (
            <StepFrame key="amount" dir={dir} reduced={reduced}>
              <div className="flex min-h-0 flex-1 flex-col justify-end">
                <AmountKeypadPad onKey={handleKey} />
                <AmountPathActions
                  zero={isZeroAmount(raw)}
                  onOwed={() => leaveAmount("owed")}
                  onRecord={() => leaveAmount("record")}
                />
              </div>
            </StepFrame>
          ) : null}
          {step === "who" ? (
            <StepFrame key="who" dir={dir} reduced={reduced}>
              <PayerPicker
                people={people}
                query={query}
                onQueryChange={setQuery}
                recentIds={recentIds}
                selectedId={person?.id ?? null}
                behavior={path === "charge" ? "select" : "advance"}
                autoFocus
                creatingId={creatingId}
                createError={creatingAccountError}
                onSelect={onPickPerson}
                onCreateAccount={createAccount}
              />
              <AnimatePresence>
                {path === "charge" && person ? (
                  <div key={person.id}>
                    <div className="px-5">
                      <label
                        htmlFor="charge-due"
                        className="font-atlas-mono text-[11px] uppercase tracking-[0.14em] text-stone"
                      >
                        Due
                      </label>
                      <input
                        id="charge-due"
                        type="date"
                        value={dueAt}
                        min={localDate()}
                        className="mt-1 w-full border-b border-hair bg-transparent py-2 font-atlas-mono text-sm text-bone caret-gold outline-none"
                        onChange={(event) => setDueAt(event.target.value)}
                      />
                    </div>
                    <DockedButton
                      busy={busy}
                      disabled={!api}
                      onClick={() => void submitCharge(person)}
                    >
                      {chargeButtonLabel(person)}
                    </DockedButton>
                  </div>
                ) : null}
              </AnimatePresence>
            </StepFrame>
          ) : null}
          {step === "method" && person ? (
            <StepFrame key="method" dir={dir} reduced={reduced}>
              <MethodList
                person={person}
                selectedId={methodId}
                otherNote={otherNote}
                onSelect={setMethodId}
                onOtherNote={setOtherNote}
              />
              <AnimatePresence>
                {methodId ? (
                  <DockedButton
                    key={methodId}
                    busy={busy}
                    disabled={!api}
                    onClick={() => void submitPayment(person, methodId)}
                  >
                    {recordButtonLabel(cents)}
                  </DockedButton>
                ) : null}
              </AnimatePresence>
            </StepFrame>
          ) : null}
          {step === "result" && path === "pay" && receipt ? (
            <StepFrame key="receipt" dir={dir} reduced={reduced}>
              <BillingResult
                kind="receipt"
                person={payerDisplayName(person ?? { firstName: "", lastName: "" })}
                plan={person?.plan?.trim() || "No plan"}
                methodLabel={
                  methodId === "other"
                    ? otherNote.trim() || "Other"
                    : methodId
                      ? methodLabel(methodId)
                      : ""
                }
                receivedBy={issuedBy}
                reference={formatReceiptCode(receipt.receipt_code)}
                receipt={receipt}
                onDone={resetToAmount}
              />
            </StepFrame>
          ) : null}
          {step === "result" && path === "charge" && invoice ? (
            <StepFrame key="invoice" dir={dir} reduced={reduced}>
              <BillingResult
                kind="invoice"
                person={payerDisplayName(person ?? { firstName: "", lastName: "" })}
                plan={person?.plan?.trim() || "No plan"}
                issued={formatBillingDate(invoice.issued_at)}
                due={formatBillingDate(invoice.due_at)}
                status={invoiceStatusLabel(invoice.status)}
                reference={formatInvoiceNumber(invoice.invoice_number)}
                invoice={invoice}
                onDone={resetToAmount}
              />
            </StepFrame>
          ) : null}
        </AnimatePresence>
      </div>
    </section>
  );
}

export function ledgerPersonToPayer(
  ledger: PersonLedger,
  fallback?: PayerPerson | null,
): PayerPerson {
  return {
    id: ledger.person.person_id,
    firstName: fallback?.firstName ?? ledger.person.full_name.split(" ")[0] ?? "",
    lastName:
      fallback?.lastName ??
      ledger.person.full_name.split(" ").slice(1).join(" "),
    plan: ledger.plan_name ?? fallback?.plan ?? null,
    balanceOwedCents: ledger.balance_owed_cents,
    accountId: ledger.account?.account_id ?? fallback?.accountId ?? null,
    accountName:
      ledger.account?.primary_contact_name ?? fallback?.accountName ?? null,
  };
}
