import { useState, type ReactNode } from "react";
import { MotionConfig } from "motion/react";
import { useSearchParams } from "react-router-dom";
import {
  AmountDisplay,
  AmountKeypad,
  PayerPicker,
  SAMPLE_PAYERS,
  SAMPLE_RECENT_PAYER_IDS,
  usePayerPeople,
  withCreatedAccount,
  type PayerPerson,
} from "@/components/billing";

function PhoneFrame({
  step,
  index,
  children,
}: {
  step: "amount" | "who";
  index: string;
  children: ReactNode;
}) {
  const back = step !== "amount";
  return (
    <section
      className="billing-atlas relative flex w-[390px] max-w-full flex-col overflow-hidden"
      style={{ height: 844 }}
      aria-label={step === "amount" ? "Amount step preview" : "Who paid step preview"}
    >
      <header className="flex h-14 shrink-0 items-center justify-between px-5">
        <span className="font-atlas text-lg leading-none text-bone" aria-hidden="true">
          {back ? "←" : "×"}
        </span>
        <span className="font-atlas-mono text-[11px] tracking-[0.18em] text-stone">
          {index}
        </span>
      </header>
      <div className="relative mx-5 h-px bg-hair">
        <span
          className="absolute inset-y-0 left-0 origin-left bg-gold"
          style={{ width: "100%", transform: `scaleX(${step === "amount" ? 1 / 3 : 2 / 3})` }}
        />
      </div>
      <div className="flex min-h-0 flex-1 flex-col pt-6">{children}</div>
    </section>
  );
}

export default function BillingPreviewPage() {
  const [params] = useSearchParams();
  const reduced = params.has("reduced");
  const [raw, setRaw] = useState("125.50");
  const [people, setPeople] = useState<PayerPerson[]>(SAMPLE_PAYERS);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creatingId, setCreatingId] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [lastAction, setLastAction] = useState("Type an amount, then search and pick a payer.");

  const { query, setQuery, people: ranked, recentIds } =
    usePayerPeople({
      people,
      recentIds: SAMPLE_RECENT_PAYER_IDS,
      initialQuery: params.get("q") ?? "ri",
    });

  async function onCreateAccount(person: PayerPerson) {
    setCreateError(null);
    setCreatingId(person.id);
    await new Promise((resolve) => window.setTimeout(resolve, 280));
    const next = withCreatedAccount(person, {
      accountId: `acct-${person.id}`,
      accountName: `${person.lastName} household`,
    });
    setPeople((rows) => rows.map((row) => (row.id === person.id ? next : row)));
    setCreatingId(null);
    setLastAction(`Created a fake billing account for ${next.firstName}.`);
  }

  return (
    <MotionConfig reducedMotion={reduced ? "always" : "user"}>
      <main className="min-h-dvh bg-cellar px-4 py-8 text-bone">
        <div className="mx-auto max-w-6xl">
          <p className="font-atlas-mono text-[11px] tracking-[0.16em] text-stone">
            PREVIEW · FAKE SAMPLE DATA
          </p>
          <h1 className="mt-2 font-display text-4xl font-medium tracking-tight">
            Billing amount and who paid
          </h1>
          <p className="mt-3 max-w-2xl font-atlas text-stone">
            Composition preview for the Cash App-style Billing flow. Names,
            balances, and accounts are invented. Add{" "}
            <code className="font-atlas-mono text-bone">?reduced</code> to skip
            motion.
          </p>
          <p className="mt-2 font-atlas text-sm text-stone" role="status">
            {lastAction}
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-8">
            <PhoneFrame step="amount" index="01">
              <AmountKeypad
                value={raw}
                onChange={(next) => setRaw(next.raw)}
                onOwed={(cents) =>
                  setLastAction(`Owed $${(cents / 100).toFixed(2)} (preview only).`)
                }
                onRecord={(cents) =>
                  setLastAction(
                    `Record $${(cents / 100).toFixed(2)} (preview only).`,
                  )
                }
              />
            </PhoneFrame>
            <PhoneFrame step="who" index="02">
              <div className="px-6 pb-4">
                <AmountDisplay raw={raw} variant="who" kicker="PAYMENT" />
              </div>
              <PayerPicker
                people={ranked}
                query={query}
                onQueryChange={setQuery}
                recentIds={recentIds}
                selectedId={selectedId}
                creatingId={creatingId}
                createError={createError}
                onSelect={(person) => {
                  setSelectedId(person.id);
                  setLastAction(`Selected ${person.firstName} ${person.lastName}.`);
                }}
                onCreateAccount={onCreateAccount}
              />
            </PhoneFrame>
          </div>
        </div>
      </main>
    </MotionConfig>
  );
}
