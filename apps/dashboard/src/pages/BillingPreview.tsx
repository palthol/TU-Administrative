import { useMemo, useState } from "react";
import { MotionConfig } from "motion/react";
import { useSearchParams } from "react-router-dom";
import {
  SAMPLE_PAYERS,
  SAMPLE_RECENT_PAYER_IDS,
  sampleBillingSubmitters,
  withCreatedAccount,
  type PayerPerson,
} from "@/components/billing";
import {
  sampleLedgerFor,
  sampleMarkInvoiceSent,
  sampleUpdateSubscriptionSchedule,
} from "@/components/billing/sample-payers.ts";
import { PhoneFlow } from "@/components/billing/PhoneFlow.tsx";
import { BillingDesktop } from "@/components/billing/BillingDesktop.tsx";
import type { BillingPath } from "@/components/billing/flow-logic.ts";
import type { Staff } from "@/lib/operator.ts";

const PREVIEW_STAFF: Staff = {
  display_name: "Singh",
  role: "owner",
  auth_method: "preview",
};

const PREVIEW_CONNECTION = { apiBase: "http://localhost:3001", adminKey: "" };

export default function BillingPreviewPage() {
  const [params] = useSearchParams();
  const reduced = params.has("reduced");
  const desktop = params.has("desktop");
  const [people, setPeople] = useState<PayerPerson[]>(SAMPLE_PAYERS);
  const [selected, setSelected] = useState<PayerPerson | null>(
    SAMPLE_PAYERS.find((row) => row.firstName === "Elena") ?? SAMPLE_PAYERS[0],
  );
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [sheet, setSheet] = useState<BillingPath | null>(null);
  const balances = useMemo(() => {
    const map = new Map<string, number>();
    for (const person of SAMPLE_PAYERS) map.set(person.id, person.balanceOwedCents);
    return map;
  }, []);
  const submitters = useMemo(() => sampleBillingSubmitters(balances), [balances]);

  function syncBalances() {
    setPeople((rows) =>
      rows.map((row) => ({
        ...row,
        balanceOwedCents: balances.get(row.id) ?? row.balanceOwedCents,
      })),
    );
    setSelected((current) =>
      current
        ? {
            ...current,
            balanceOwedCents:
              balances.get(current.id) ?? current.balanceOwedCents,
          }
        : current,
    );
  }

  return (
    <MotionConfig reducedMotion={reduced ? "always" : "user"}>
      {desktop ? (
        <BillingDesktop
          staff={PREVIEW_STAFF}
          receiptsUrl={null}
          people={people}
          query={query}
          onQueryChange={setQuery}
          selected={selected}
          ledger={selected ? sampleLedgerFor(selected) : null}
          ledgerLoading={false}
          ledgerError={null}
          connection={PREVIEW_CONNECTION}
          issuedBy="Singh"
          submitters={submitters}
          sheet={sheet}
          onNavigate={() => undefined}
          onSelect={setSelected}
          onOpenSheet={setSheet}
          onCloseSheet={() => setSheet(null)}
          onComplete={syncBalances}
          onOpenReceipt={() => undefined}
          onMarkSent={async (invoiceId) => {
            if (!selected) {
              return { kind: "error", error: "Invoice not found." };
            }
            return sampleMarkInvoiceSent(sampleLedgerFor(selected), invoiceId);
          }}
          onUpdateSchedule={async (subscriptionId, input) => {
            if (!selected) {
              return { kind: "error", error: "Subscription not found." };
            }
            return sampleUpdateSubscriptionSchedule(
              sampleLedgerFor(selected),
              subscriptionId,
              input,
            );
          }}
        />
      ) : (
        <main className="flex min-h-dvh items-center justify-center bg-cellar">
          <div className="h-[844px] w-[390px] max-w-full overflow-hidden">
            <PhoneFlow
              people={people}
              recentIds={SAMPLE_RECENT_PAYER_IDS}
              issuedBy="Singh"
              submitters={submitters}
              onCreateAccount={async (person) => {
                const next = withCreatedAccount(person, {
                  accountId: `acct-${person.id}`,
                  accountName: `${person.lastName} household`,
                });
                setPeople((rows) =>
                  rows.map((row) => (row.id === person.id ? next : row)),
                );
              }}
              onPeopleChange={setPeople}
              onComplete={syncBalances}
            />
          </div>
        </main>
      )}
    </MotionConfig>
  );
}
