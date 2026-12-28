import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { Staff } from "@/lib/operator";
import {
  createSessionContent,
  listSessionContent,
  resultMessage,
  readSessionContent,
  updateSessionContent,
} from "@/lib/scheduling-api";
import {
  ACTOR_REQUIRED_MESSAGE,
  SHARED_KEY_NOTES_MESSAGE,
  canGenerateSessions,
  usesSharedOperatorKey,
  validateSessionNotes,
  type SchedulingResult,
  type SessionContent,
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

export function SessionNotes({
  connection,
  staff,
  sessionId,
}: {
  connection: Connection;
  staff: Staff;
  sessionId: string;
}) {
  const { apiBase, adminKey } = connection;
  const [refresh, setRefresh] = useState(0);
  const load = useCallback(
    async (signal: AbortSignal) => {
      const current = resultOrThrow(
        await readSessionContent({ apiBase, adminKey }, sessionId, signal),
        "Could not load session notes.",
      );
      const listed = await listSessionContent(
        { apiBase, adminKey },
        sessionId,
        signal,
      );
      const history = listed.kind === "ok" ? listed.value : current ? [current] : [];
      return { current, history };
    },
    [apiBase, adminKey, sessionId, refresh],
  );
  const state = useRead(load, `${sessionId}:notes:${refresh}`);
  const sharedKey = usesSharedOperatorKey(staff);
  const canWrite = canGenerateSessions(staff.role);

  return (
    <div className="stack session-notes">
      <h3 className="section-label">Class notes</h3>
      {sharedKey && <Limitation>{SHARED_KEY_NOTES_MESSAGE}</Limitation>}
      {!canWrite && <Limitation>Finance can read notes, not edit them.</Limitation>}
      <ReadStatus state={state} />
      {state.data && state.data.history.length > 1 && (
        <ul className="notes-list">
          {state.data.history.map((row) => (
            <li key={row.id}>
              {row.notes?.trim() || "Empty note"} · {row.visibility}
            </li>
          ))}
        </ul>
      )}
      {state.data && (
        <NotesEditor
          connection={connection}
          sessionId={sessionId}
          existing={state.data.current}
          sharedKey={sharedKey}
          canWrite={canWrite}
          onSaved={() => setRefresh((n) => n + 1)}
        />
      )}
    </div>
  );
}

function NotesEditor({
  connection,
  sessionId,
  existing,
  sharedKey,
  canWrite,
  onSaved,
}: {
  connection: Connection;
  sessionId: string;
  existing: SessionContent | null;
  sharedKey: boolean;
  canWrite: boolean;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState(existing?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    setDraft(existing?.notes ?? "");
  }, [existing?.id, existing?.notes]);
  const invalid = validateSessionNotes(draft);
  const unchanged = (existing?.notes ?? "") === draft;

  async function save() {
    if (busy || invalid || !canWrite) return;
    setBusy(true);
    setError("");
    setNotice("");
    const notes = draft.trim();
    let result = existing
      ? await updateSessionContent(connection, sessionId, {
          notes: notes || null,
        })
      : await createSessionContent(connection, sessionId, { notes });
    if (
      !existing &&
      result.kind === "error" &&
      /already exist/i.test(result.error)
    ) {
      result = await updateSessionContent(connection, sessionId, {
        notes: notes || null,
      });
    }
    setBusy(false);
    if (result.kind !== "ok") {
      setError(
        result.kind === "error" && result.error === ACTOR_REQUIRED_MESSAGE
          ? ACTOR_REQUIRED_MESSAGE
          : resultMessage(result, "Could not save notes."),
      );
      return;
    }
    setNotice("Notes saved.");
    onSaved();
  }

  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      {existing ? (
        <p className="muted">Staff notes for this session.</p>
      ) : (
        <p className="empty-state">No notes for this session.</p>
      )}
      <label htmlFor={`session-notes-${sessionId}`}>Notes</label>
      <Textarea
        id={`session-notes-${sessionId}`}
        value={draft}
        rows={6}
        disabled={!canWrite || busy}
        onChange={(e) => {
          setDraft(e.target.value);
          setNotice("");
        }}
      />
      {invalid && <p role="alert">{invalid}</p>}
      {canWrite && (
        <Button type="submit" disabled={busy || Boolean(invalid) || unchanged}>
          {existing ? "Save notes" : "Create notes"}
        </Button>
      )}
      {busy && <p role="status">Saving…</p>}
      {notice && <p role="status">{notice}</p>}
      {error && (
        <p role="alert" className="error-message">
          {error}
        </p>
      )}
      {error === ACTOR_REQUIRED_MESSAGE && sharedKey && (
        <Limitation>{SHARED_KEY_NOTES_MESSAGE}</Limitation>
      )}
    </form>
  );
}
