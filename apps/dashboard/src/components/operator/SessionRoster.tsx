import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { searchPath, type Participant, type Staff } from "@/lib/operator";
import { readAdmin } from "@/lib/operator-api";
import {
  adjustParticipantCredits,
  bookSession,
  cancelBooking,
  checkInBooking,
  markBookingNoShow,
  readParticipantCredits,
  readSessionRoster,
  resultMessage,
} from "@/lib/scheduling-api";
import {
  WRITE_FORBIDDEN_MESSAGE,
  bookResultMessage,
  bookingDisplayName,
  bookingStatusLabel,
  cancelCreditNote,
  canGenerateSessions,
  checkInResultMessage,
  creditStateLabel,
  creditSummary,
  needsCreditOverride,
  noShowAvailable,
  sessionIsFull,
  validateCreditAdjustment,
  type ClassCredits,
  type ScheduledSession,
  type SchedulingResult,
  type SessionBooking,
  type SessionRoster as Roster,
} from "@/lib/scheduling";
import {
  Limitation,
  ReadStatus,
  useRead,
  type Connection,
} from "./shared";

function resultOrThrow<T>(result: SchedulingResult<T>, fallback: string): T {
  if (result.kind === "aborted") {
    throw new DOMException("Aborted", "AbortError");
  }
  if (result.kind === "ok") return result.value;
  throw new Error(resultMessage(result, fallback));
}

export function SessionRoster({
  connection,
  staff,
  session,
}: {
  connection: Connection;
  staff: Staff;
  session: ScheduledSession;
}) {
  const { apiBase, adminKey } = connection;
  const [refresh, setRefresh] = useState(0);
  const load = useCallback(
    async (signal: AbortSignal) =>
      resultOrThrow<Roster>(
        await readSessionRoster({ apiBase, adminKey }, session.id, signal),
        "Could not load the roster.",
      ),
    [apiBase, adminKey, session.id, refresh],
  );
  const state = useRead(load, `${session.id}:${refresh}`);
  const roster = state.data;
  const canWrite = canGenerateSessions(staff.role);

  return (
    <div className="stack roster-block">
      <h3 className="section-label">Roster</h3>
      <ReadStatus state={state} />
      {roster && (
        <p className="muted">
          {roster.booked_count ?? "Unavailable"} booked /{" "}
          {roster.capacity ?? "Unavailable"} · {roster.waitlist_count ?? "Unavailable"}{" "}
          waitlist
        </p>
      )}
      {roster?.rows.length === 0 && (
        <p className="empty-state">No bookings for this session.</p>
      )}
      {roster?.rows.map((booking) => (
        <RosterRow
          key={booking.id}
          connection={connection}
          canWrite={canWrite}
          session={session}
          booking={booking}
          onChanged={() => setRefresh((n) => n + 1)}
        />
      ))}
      {canWrite ? (
        <BookMember
          connection={connection}
          session={session}
          roster={roster}
          onBooked={() => setRefresh((n) => n + 1)}
        />
      ) : (
        <Limitation>{WRITE_FORBIDDEN_MESSAGE}</Limitation>
      )}
    </div>
  );
}

function RosterRow({
  connection,
  canWrite,
  session,
  booking,
  onChanged,
}: {
  connection: Connection;
  canWrite: boolean;
  session: ScheduledSession;
  booking: SessionBooking;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmCancel, setConfirmCancel] = useState(false);
  const started = noShowAvailable(session.starts_at);
  const active = booking.status === "booked" || booking.status === "waitlisted";

  async function run(action: string, work: () => Promise<string>) {
    if (busy) return;
    setBusy(action);
    setError("");
    setNotice("");
    try {
      setNotice(await work());
      onChanged();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "That action did not finish.",
      );
    } finally {
      setBusy(null);
      setConfirmCancel(false);
    }
  }

  return (
    <article className="roster-row">
      <div>
        <h4>{bookingDisplayName(booking)}</h4>
        <p className="muted">
          {bookingStatusLabel(booking.status)} · {creditStateLabel(booking.credit_state)}
          {booking.participant?.is_placeholder ? " · Placeholder" : ""}
        </p>
        {booking.participant?.email && (
          <p className="muted">{booking.participant.email}</p>
        )}
      </div>
      {canWrite && active && (
        <div className="actions">
          {booking.status === "booked" && (
            <Button
              variant="outline"
              disabled={Boolean(busy)}
              onClick={() =>
                void run("check-in", async () => {
                  const result = await checkInBooking(connection, booking.id);
                  if (result.kind !== "ok") {
                    throw new Error(resultMessage(result, "Could not check in."));
                  }
                  return checkInResultMessage(result.value);
                })
              }
            >
              Check in
            </Button>
          )}
          {booking.status === "booked" && (
            <Button
              variant="outline"
              disabled={Boolean(busy) || !started}
              title={
                started ? undefined : "No-show is available at session start."
              }
              onClick={() =>
                void run("no-show", async () => {
                  const result = await markBookingNoShow(connection, booking.id);
                  if (result.kind !== "ok") {
                    throw new Error(resultMessage(result, "Could not mark no-show."));
                  }
                  return "Marked no-show. A held credit is consumed.";
                })
              }
            >
              Mark no-show
            </Button>
          )}
          {!confirmCancel ? (
            <Button
              variant="outline"
              disabled={Boolean(busy)}
              onClick={() => setConfirmCancel(true)}
            >
              Cancel booking
            </Button>
          ) : (
            <>
              <p className="muted">{cancelCreditNote(session.starts_at)}</p>
              <Button
                disabled={Boolean(busy)}
                onClick={() =>
                  void run("cancel", async () => {
                    const result = await cancelBooking(connection, booking.id);
                    if (result.kind !== "ok") {
                      throw new Error(
                        resultMessage(result, "Could not cancel this booking."),
                      );
                    }
                    const promoted = result.value.promoted
                      ? ` Promoted ${bookingDisplayName(result.value.promoted)}.`
                      : "";
                    const late = result.value.booking.status === "late_cancelled";
                    return late
                      ? `Late cancel recorded. Credit consumed.${promoted}`
                      : `Booking cancelled. Credit released.${promoted}`;
                  })
                }
              >
                Confirm cancel
              </Button>
              <Button
                type="button"
                variant="ghost"
                disabled={Boolean(busy)}
                onClick={() => setConfirmCancel(false)}
              >
                Keep booking
              </Button>
            </>
          )}
        </div>
      )}
      {!started && booking.status === "booked" && canWrite && (
        <p className="muted">No-show is available at session start.</p>
      )}
      {busy && <p role="status">Saving…</p>}
      {notice && <p role="status">{notice}</p>}
      {error && (
        <p role="alert" className="error-message">
          {error}
        </p>
      )}
    </article>
  );
}

function BookMember({
  connection,
  session,
  roster,
  onBooked,
}: {
  connection: Connection;
  session: ScheduledSession;
  roster: Roster | undefined;
  onBooked: () => void;
}) {
  const { apiBase, adminKey } = connection;
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [selected, setSelected] = useState<Participant | null>(null);
  const [override, setOverride] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const waitlist = roster ? sessionIsFull(roster) : false;

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query), 250);
    return () => clearTimeout(timer);
  }, [query]);

  const path = searchPath(debounced);
  const searchLoad = useCallback(
    (signal: AbortSignal) =>
      path
        ? readAdmin<{ rows: Participant[] }>(apiBase, adminKey, path, signal)
        : Promise.resolve({ rows: [] }),
    [apiBase, adminKey, path],
  );
  const search = useRead(searchLoad, path || "idle");
  const settled = debounced === query;
  const rows = settled && path ? (search.data?.rows ?? []) : [];

  const creditsLoad = useCallback(
    async (signal: AbortSignal) => {
      if (!selected) return null;
      return resultOrThrow<ClassCredits>(
        await readParticipantCredits(
          { apiBase, adminKey },
          selected.participant_id,
          { sessionId: session.id },
          signal,
        ),
        "Could not load class credits.",
      );
    },
    [apiBase, adminKey, selected, session.id],
  );
  const creditsState = useRead(
    creditsLoad,
    selected ? `credits:${selected.participant_id}:${session.id}` : "credits-idle",
  );
  const credits = creditsState.data;
  const overrideNeeded = credits ? needsCreditOverride(credits) : false;

  async function onBook() {
    if (!selected || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    const result = await bookSession(connection, session.id, {
      participant_id: selected.participant_id,
      override: overrideNeeded ? override : false,
    });
    setBusy(false);
    if (result.kind !== "ok") {
      setError(resultMessage(result, "Could not book this member."));
      return;
    }
    setNotice(bookResultMessage(result.value));
    setSelected(null);
    setQuery("");
    setOverride(false);
    onBooked();
  }

  return (
    <div className="stack book-member">
      <h3 className="section-label">Book member</h3>
      {waitlist && (
        <p className="muted">Session is full. Booking will waitlist.</p>
      )}
      <label htmlFor="book-member-search">Find a participant</label>
      <Input
        id="book-member-search"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setSelected(null);
          setNotice("");
          setError("");
        }}
        autoComplete="off"
        placeholder="Name, email, or phone"
      />
      {query.trim().length >= 2 && (
        <div className="search-results">
          {!settled ? <p role="status">Searching…</p> : <ReadStatus state={search} />}
          {settled && !search.loading && !search.error && rows.length === 0 && (
            <p className="empty-state">No matches. Try another name or contact.</p>
          )}
          {rows.map((person) => (
            <button
              type="button"
              key={person.participant_id}
              className="person-result"
              onClick={() => {
                setSelected(person);
                setOverride(false);
                setError("");
                setNotice("");
              }}
            >
              <strong>{person.full_name}</strong>
              <span>{person.email || "Email not recorded"}</span>
            </button>
          ))}
        </div>
      )}
      {selected && (
        <div className="stack">
          <p>
            <strong>{selected.full_name}</strong>
          </p>
          <ReadStatus state={creditsState} />
          {credits && <p>{creditSummary(credits)}</p>}
          {overrideNeeded && (
            <label className="override-row">
              <input
                type="checkbox"
                checked={override}
                onChange={(e) => setOverride(e.target.checked)}
              />
              Book without credit
            </label>
          )}
          {overrideNeeded && !override && (
            <p className="muted">
              No credits remaining. Check “Book without credit” to override.
            </p>
          )}
          <CreditAdjust
            connection={connection}
            participantId={selected.participant_id}
            weekStart={credits?.week_start}
            onAdjusted={() => creditsState.retry()}
          />
          <Button
            type="button"
            disabled={busy || (overrideNeeded && !override)}
            onClick={() => void onBook()}
          >
            Book member
          </Button>
        </div>
      )}
      {busy && <p role="status">Saving…</p>}
      {notice && <p role="status">{notice}</p>}
      {error && (
        <p role="alert" className="error-message">
          {error}
        </p>
      )}
    </div>
  );
}

function CreditAdjust({
  connection,
  participantId,
  weekStart,
  onAdjusted,
}: {
  connection: Connection;
  participantId: string;
  weekStart?: string;
  onAdjusted: () => void;
}) {
  const [quantity, setQuantity] = useState("1");
  const [reason, setReason] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const invalid = validateCreditAdjustment(quantity, reason);

  async function onSubmit() {
    if (busy || invalid) return;
    setBusy(true);
    setError("");
    setNotice("");
    const result = await adjustParticipantCredits(connection, participantId, {
      quantity: Number(quantity),
      reason: reason.trim(),
      ...(weekStart ? { week_start: weekStart } : {}),
    });
    setBusy(false);
    setConfirm(false);
    if (result.kind !== "ok") {
      setError(resultMessage(result, "Could not adjust credits."));
      return;
    }
    setNotice(
      `Adjusted by ${result.value.adjustment.quantity}. ${creditSummary(result.value.credits)}`,
    );
    setReason("");
    onAdjusted();
  }

  return (
    <form
      className="stack credit-adjust"
      onSubmit={(e) => {
        e.preventDefault();
        if (invalid) return;
        if (!confirm) {
          setConfirm(true);
          return;
        }
        void onSubmit();
      }}
    >
      <h4 className="section-label">Adjust credits</h4>
      <label htmlFor={`credit-qty-${participantId}`}>Quantity</label>
      <Input
        id={`credit-qty-${participantId}`}
        inputMode="numeric"
        value={quantity}
        onChange={(e) => {
          setQuantity(e.target.value);
          setConfirm(false);
        }}
      />
      <label htmlFor={`credit-reason-${participantId}`}>Reason</label>
      <Input
        id={`credit-reason-${participantId}`}
        value={reason}
        onChange={(e) => {
          setReason(e.target.value);
          setConfirm(false);
        }}
      />
      {invalid && confirm && <p role="alert">{invalid}</p>}
      {confirm && !invalid && (
        <p>
          {Number(quantity) > 0 ? "Add" : "Remove"} {Math.abs(Number(quantity))} credit
          {Math.abs(Number(quantity)) === 1 ? "" : "s"} this week?
        </p>
      )}
      <Button type="submit" variant="outline" disabled={busy || Boolean(invalid)}>
        {confirm ? "Confirm adjustment" : "Adjust credits"}
      </Button>
      {busy && <p role="status">Saving…</p>}
      {notice && <p role="status">{notice}</p>}
      {error && (
        <p role="alert" className="error-message">
          {error}
        </p>
      )}
    </form>
  );
}
