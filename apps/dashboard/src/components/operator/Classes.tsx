import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  displayDate,
  isDate,
  localDate,
  type Session,
  type Staff,
} from "@/lib/operator";
import { readAgenda, readSessionWindow } from "@/lib/operator-api";
import {
  generateFourWeeks,
  readSessionDetail,
  resultMessage,
} from "@/lib/scheduling-api";
import {
  GENERATE_FORBIDDEN_MESSAGE,
  beginGenerate,
  canGenerateSessions,
  defaultSessionWindow,
  generateResultMessage,
  groupSessionsByLocalDate,
  seatSummary,
  shiftSessionWindow,
  type GenerateStatus,
  type ScheduledSession,
  type SessionWindow,
} from "@/lib/scheduling";
import {
  Limitation,
  Panel,
  ReadStatus,
  useRead,
  type Connection,
} from "./shared";
import { SessionNotes } from "./SessionNotes";
import { SessionRoster } from "./SessionRoster";

function sessionTime(value: string): string {
  return new Date(value).toLocaleTimeString("en-US", {
    timeZone: "America/New_York",
    hour: "numeric",
    minute: "2-digit",
  });
}

function SessionCard({
  session,
  onOpen,
}: {
  session: ScheduledSession;
  onOpen: (session: ScheduledSession) => void;
}) {
  return (
    <article className="class-card">
      <p className="class-time">{sessionTime(session.starts_at)}</p>
      <div>
        <h3>{session.session_label || "Class"}</h3>
        <p className="muted">
          {session.cancelled_at ? "Cancelled" : "Scheduled"} · Ends{" "}
          {sessionTime(session.ends_at)}
        </p>
        <p className="seat-line">{seatSummary(session)}</p>
      </div>
      <Button variant="outline" onClick={() => onOpen(session)}>
        Open session
      </Button>
    </article>
  );
}

export function Agenda({
  connection,
  day,
  onOpen,
}: {
  connection: Connection;
  day: string;
  onOpen: (session: Session) => void;
}) {
  const { apiBase, adminKey } = connection;
  const load = useCallback(
    (signal: AbortSignal) => readAgenda(apiBase, adminKey, day, signal),
    [apiBase, adminKey, day],
  );
  const state = useRead(load, day);
  return (
    <Panel
      title="Classes"
      hint={`${displayDate(day)} • America/New_York`}
      action={
        <Button
          variant="outline"
          onClick={state.retry}
          disabled={state.loading}
        >
          Refresh classes
        </Button>
      }
    >
      <ReadStatus state={state} />
      {state.data?.partial && (
        <Limitation>
          Partial agenda: this local day exceeds the 2,000-record safety cap.
        </Limitation>
      )}
      {state.data?.rows.length === 0 && (
        <p className="empty-state">
          No recorded class sessions for this local day.
        </p>
      )}
      <div className="agenda">
        {state.data?.rows.map((session) => (
          <SessionCard key={session.id} session={session} onOpen={onOpen} />
        ))}
      </div>
    </Panel>
  );
}

export function Classes({
  connection,
  staff,
  day,
  setDay,
  session,
  setSession,
}: {
  connection: Connection;
  staff: Staff;
  day: string;
  setDay: (day: string) => void;
  session: Session | null;
  setSession: (session: Session | null) => void;
}) {
  const [range, setRange] = useState<SessionWindow>(() =>
    defaultSessionWindow(day),
  );
  const [draftStart, setDraftStart] = useState(range.start);
  const [draftEnd, setDraftEnd] = useState(range.end);
  const [generate, setGenerate] = useState<GenerateStatus>({ phase: "idle" });

  useEffect(() => {
    setDraftStart(range.start);
    setDraftEnd(range.end);
  }, [range]);

  useEffect(() => {
    if (!session) return;
    const instant = new Date(session.starts_at);
    if (!Number.isFinite(instant.getTime())) return;
    const sessionDay = localDate(instant);
    if (sessionDay < range.start || sessionDay > range.end) {
      setRange(defaultSessionWindow(sessionDay));
    }
  }, [session, range.start, range.end]);

  const validRange =
    isDate(draftStart) && isDate(draftEnd) && draftStart <= draftEnd;
  const allowGenerate = canGenerateSessions(staff.role);

  function applyWindow(next: SessionWindow) {
    setRange(next);
    setDay(next.start);
    setSession(null);
  }

  async function onGenerate() {
    const next = beginGenerate(generate);
    if (!next) return;
    if (!allowGenerate) {
      setGenerate({ phase: "error", error: GENERATE_FORBIDDEN_MESSAGE });
      return;
    }
    setGenerate(next);
    const result = await generateFourWeeks(connection);
    if (result.kind === "aborted") {
      setGenerate({ phase: "idle" });
      return;
    }
    if (result.kind === "ok") {
      setGenerate({ phase: "success", result: result.value });
      return;
    }
    setGenerate({
      phase: "error",
      error: resultMessage(result, "Could not generate sessions."),
    });
  }

  return (
    <div className="stack">
      <form
        className="date-filter"
        onSubmit={(e) => {
          e.preventDefault();
          if (validRange) applyWindow({ start: draftStart, end: draftEnd });
        }}
      >
        <label htmlFor="class-start">Start date (New York)</label>
        <Input
          id="class-start"
          type="date"
          value={draftStart}
          onChange={(e) => setDraftStart(e.target.value)}
        />
        <label htmlFor="class-end">End date (New York)</label>
        <Input
          id="class-end"
          type="date"
          value={draftEnd}
          onChange={(e) => setDraftEnd(e.target.value)}
        />
        <Button disabled={!validRange}>Apply dates</Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => applyWindow(shiftSessionWindow(range.start, range.end, -1))}
        >
          Previous range
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => applyWindow(shiftSessionWindow(range.start, range.end, 1))}
        >
          Next range
        </Button>
      </form>
      {!validRange && (
        <p role="alert">Enter valid dates with the end on or after the start.</p>
      )}
      <Panel
        title="Generate sessions"
        hint="Creates the next 4 gym-local weeks from active weekly classes. Running it again does not duplicate existing sessions."
      >
        <div className="actions">
          <Button
            type="button"
            onClick={() => void onGenerate()}
            disabled={generate.phase === "pending" || !allowGenerate}
          >
            Generate 4 weeks
          </Button>
        </div>
        {generate.phase === "pending" && (
          <p role="status">Generating…</p>
        )}
        {generate.phase === "success" && (
          <p role="status">{generateResultMessage(generate.result)}</p>
        )}
        {generate.phase === "error" && (
          <p role="alert" className="error-message">
            {generate.error}
          </p>
        )}
        {!allowGenerate && (
          <Limitation>{GENERATE_FORBIDDEN_MESSAGE}</Limitation>
        )}
      </Panel>
      <SessionList
        connection={connection}
        range={range}
        generateKey={
          generate.phase === "success"
            ? `${generate.result.start}:${generate.result.created_count}:${generate.result.skipped_count}`
            : "idle"
        }
        onOpen={setSession}
      />
      {session && (
        <SessionDetail
          connection={connection}
          staff={staff}
          session={session}
          onClose={() => setSession(null)}
        />
      )}
    </div>
  );
}

function SessionList({
  connection,
  range,
  generateKey,
  onOpen,
}: {
  connection: Connection;
  range: SessionWindow;
  generateKey: string;
  onOpen: (session: ScheduledSession) => void;
}) {
  const { apiBase, adminKey } = connection;
  const identity = `${range.start}:${range.end}:${generateKey}`;
  const load = useCallback(
    (signal: AbortSignal) =>
      readSessionWindow(apiBase, adminKey, range.start, range.end, signal),
    [apiBase, adminKey, range.start, range.end],
  );
  const state = useRead(load, identity);
  const groups = state.data ? groupSessionsByLocalDate(state.data.rows) : [];
  return (
    <Panel
      title="Sessions"
      hint={`${displayDate(range.start)} – ${displayDate(range.end)} • America/New_York`}
      action={
        <Button
          variant="outline"
          onClick={state.retry}
          disabled={state.loading}
        >
          Refresh sessions
        </Button>
      }
    >
      <ReadStatus state={state} />
      {state.data?.partial && (
        <Limitation>
          Partial list: this range exceeds the 2,000-record safety cap.
        </Limitation>
      )}
      {state.data && state.data.rows.length === 0 && !state.loading && (
        <p className="empty-state">
          No scheduled sessions in this date range.
        </p>
      )}
      <div className="agenda">
        {groups.map((group) => (
          <section key={group.day} className="session-day">
            <h3 className="section-label">{displayDate(group.day)}</h3>
            {group.sessions.map((row) => (
              <SessionCard key={row.id} session={row} onOpen={onOpen} />
            ))}
          </section>
        ))}
      </div>
    </Panel>
  );
}

function SessionDetail({
  connection,
  staff,
  session,
  onClose,
}: {
  connection: Connection;
  staff: Staff;
  session: Session;
  onClose: () => void;
}) {
  const { apiBase, adminKey } = connection;
  const load = useCallback(
    async (signal: AbortSignal) => {
      const result = await readSessionDetail(
        { apiBase, adminKey },
        session.id,
        signal,
      );
      if (result.kind === "aborted") {
        throw new DOMException("Aborted", "AbortError");
      }
      if (result.kind === "ok") return result.value;
      throw new Error(resultMessage(result, "Could not load this session."));
    },
    [apiBase, adminKey, session.id],
  );
  const state = useRead(load, session.id);
  const detailed = state.data;
  return (
    <Panel
      title={session.session_label || "Class"}
      hint={displayDate(session.starts_at, true)}
      action={
        <Button variant="ghost" onClick={onClose}>
          Close session
        </Button>
      }
    >
      <ReadStatus state={state} />
      {(detailed?.cancelled_at || session.cancelled_at) && (
        <p>Session cancelled.</p>
      )}
      {detailed && (
        <>
          <div className="metric-grid">
            <div className="metric">
              <span>Booked</span>
              <strong>
                {detailed.booked_count == null
                  ? "Unavailable"
                  : detailed.booked_count}
              </strong>
            </div>
            <div className="metric">
              <span>Capacity</span>
              <strong>
                {detailed.capacity == null ? "Unavailable" : detailed.capacity}
              </strong>
            </div>
            <div className="metric">
              <span>Waitlist</span>
              <strong>
                {detailed.waitlist_count == null
                  ? "Unavailable"
                  : detailed.waitlist_count}
              </strong>
            </div>
          </div>
          <p className="muted">{seatSummary(detailed)}</p>
          <SessionRoster
            connection={connection}
            staff={staff}
            session={detailed}
          />
          <SessionNotes
            connection={connection}
            staff={staff}
            sessionId={detailed.id}
          />
        </>
      )}
      <Button variant="outline" onClick={state.retry} disabled={state.loading}>
        Refresh session
      </Button>
    </Panel>
  );
}
