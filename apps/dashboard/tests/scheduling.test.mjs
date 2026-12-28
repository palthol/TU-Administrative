import assert from "node:assert/strict";
import test from "node:test";
import {
  GENERATE_SESSIONS_PATH,
  SESSIONS_PATH,
  WRITE_FORBIDDEN_MESSAGE,
  addCalendarDays,
  beginGenerate,
  canGenerateSessions,
  countLabel,
  defaultSessionWindow,
  generateResultMessage,
  groupSessionsByLocalDate,
  parseGenerateSessionsResult,
  parseScheduledSession,
  schedulingErrorMessage,
  seatSummary,
  sessionDetailPath,
  sessionListQuery,
  sessionsInRange,
  shiftSessionWindow,
  utcQueryEnd,
  windowLengthDays,
} from "../src/lib/scheduling.ts";
import { generateFourWeeks } from "../src/lib/scheduling-api.ts";
import { agendaQuery } from "../src/lib/operator.ts";

const SESSION = {
  id: "sess-1",
  starts_at: "2026-10-03T23:00:00.000Z",
  ends_at: "2026-10-04T00:00:00.000Z",
  session_label: "Gi Fundamentals",
  cancelled_at: null,
  class_id: "class-1",
  notes: null,
  capacity: 16,
  booked_count: 10,
  occupied_count: 12,
  open_count: 4,
  waitlist_count: 3,
};

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function withFetch(impl, run) {
  const original = globalThis.fetch;
  globalThis.fetch = impl;
  try {
    await run();
  } finally {
    globalThis.fetch = original;
  }
}

test("session list query uses scheduling-v2 and extends the UTC end by one day", () => {
  const params = new URL(`http://local${sessionListQuery("2026-06-01", "2026-06-14", 200)}`)
    .searchParams;
  assert.equal(sessionListQuery("2026-06-01", "2026-06-14").startsWith(SESSIONS_PATH), true);
  assert.equal(params.get("start"), "2026-06-01");
  assert.equal(params.get("end"), "2026-06-15");
  assert.equal(params.get("include_cancelled"), "true");
  assert.equal(params.get("limit"), "200");
  assert.equal(params.get("offset"), "200");
});

test("agenda query now hits scheduling-v2", () => {
  const path = agendaQuery("2026-12-31", 0);
  assert.match(path, /\/scheduling-v2\/sessions\?/);
  const params = new URL(`http://local${path}`).searchParams;
  assert.equal(params.get("start"), "2026-12-31");
  assert.equal(params.get("end"), "2027-01-01");
});

test("default window is 14 inclusive gym-local days", () => {
  assert.deepEqual(defaultSessionWindow("2026-06-01"), {
    start: "2026-06-01",
    end: "2026-06-14",
  });
  assert.equal(windowLengthDays("2026-06-01", "2026-06-14"), 14);
  assert.equal(utcQueryEnd("2026-06-14"), "2026-06-15");
});

test("range navigation shifts by the current inclusive span", () => {
  assert.deepEqual(shiftSessionWindow("2026-06-01", "2026-06-14", 1), {
    start: "2026-06-15",
    end: "2026-06-28",
  });
  assert.deepEqual(shiftSessionWindow("2026-06-01", "2026-06-14", -1), {
    start: "2026-05-18",
    end: "2026-05-31",
  });
});

test("session parser keeps zero counts and treats missing counts as unavailable", () => {
  const parsed = parseScheduledSession({
    ...SESSION,
    booked_count: 0,
    waitlist_count: "0",
    occupied_count: 0,
    open_count: 16,
  });
  assert.equal(parsed?.booked_count, 0);
  assert.equal(parsed?.waitlist_count, 0);
  assert.equal(parseScheduledSession({ id: "x" }), null);
  const missing = parseScheduledSession({
    id: "sess-2",
    starts_at: SESSION.starts_at,
    ends_at: SESSION.ends_at,
  });
  assert.equal(missing?.booked_count, null);
  assert.equal(missing?.capacity, null);
  assert.equal(countLabel(null), "Unavailable");
  assert.equal(countLabel(0), "0");
});

test("seat summary names booked, capacity, and waitlist without inventing zeros", () => {
  assert.equal(seatSummary(SESSION), "10 booked / 16 · 3 waitlist");
  assert.equal(
    seatSummary({ ...SESSION, booked_count: null, capacity: null, waitlist_count: null }),
    "Unavailable booked / Unavailable · Unavailable waitlist",
  );
});

test("range filter keeps late local classes and drops adjacent-day rows", () => {
  const rows = [
    parseScheduledSession({ ...SESSION, id: "late", starts_at: "2026-10-04T02:00:00Z" }),
    parseScheduledSession({ ...SESSION, id: "previous", starts_at: "2026-10-03T03:59:59Z" }),
    parseScheduledSession({ ...SESSION, id: "first", starts_at: "2026-10-03T04:00:00Z" }),
    parseScheduledSession({ ...SESSION, id: "next", starts_at: "2026-10-04T04:00:00Z" }),
  ].filter(Boolean);
  assert.deepEqual(
    sessionsInRange(rows, "2026-10-03", "2026-10-03").map((s) => s.id),
    ["first", "late"],
  );
});

test("sessions group by New York local date in time order", () => {
  const rows = sessionsInRange(
    [
      parseScheduledSession({ ...SESSION, id: "b", starts_at: "2026-10-03T23:30:00Z" }),
      parseScheduledSession({ ...SESSION, id: "a", starts_at: "2026-10-03T22:00:00Z" }),
      parseScheduledSession({ ...SESSION, id: "c", starts_at: "2026-10-04T23:00:00Z" }),
    ].filter(Boolean),
    "2026-10-03",
    "2026-10-04",
  );
  const groups = groupSessionsByLocalDate(rows);
  assert.deepEqual(
    groups.map((g) => [g.day, g.sessions.map((s) => s.id)]),
    [
      ["2026-10-03", ["a", "b"]],
      ["2026-10-04", ["c"]],
    ],
  );
});

test("generate result copy distinguishes created vs already existing", () => {
  assert.equal(
    generateResultMessage({
      start: "2026-06-01",
      end: "2026-06-28",
      created_count: 8,
      skipped_count: 20,
    }),
    "Created 8 sessions. 20 already existed. 2026-06-01 through 2026-06-28.",
  );
  assert.equal(
    generateResultMessage({
      start: "2026-06-01",
      end: "2026-06-28",
      created_count: 0,
      skipped_count: 28,
    }),
    "No new sessions. 28 already existed. 2026-06-01 through 2026-06-28.",
  );
  assert.equal(
    generateResultMessage({
      start: "2026-06-01",
      end: "2026-06-28",
      created_count: 0,
      skipped_count: 0,
    }),
    "No sessions to create. 2026-06-01 through 2026-06-28.",
  );
  assert.equal(
    parseGenerateSessionsResult({ ok: true, created_count: 1 }),
    null,
  );
});

test("generate action cannot double-submit while pending", () => {
  assert.equal(beginGenerate({ phase: "pending" }), null);
  assert.deepEqual(beginGenerate({ phase: "idle" }), { phase: "pending" });
  assert.deepEqual(
    beginGenerate({
      phase: "success",
      result: { start: "a", end: "b", created_count: 0, skipped_count: 1 },
    }),
    { phase: "pending" },
  );
});

test("finance cannot generate sessions", () => {
  assert.equal(canGenerateSessions("finance"), false);
  assert.equal(canGenerateSessions("owner"), true);
  assert.equal(canGenerateSessions("front_desk"), true);
  assert.equal(
    schedulingErrorMessage(403, { error: "forbidden" }, "x"),
    "Your staff role cannot change this.",
  );
});

test("generateFourWeeks posts an empty body and reads created vs skipped counts", async () => {
  const connection = { apiBase: "http://localhost:3001", adminKey: "test-key" };
  await withFetch(async (input, init) => {
    assert.equal(String(input), `http://localhost:3001${GENERATE_SESSIONS_PATH}`);
    assert.equal(init?.method, "POST");
    assert.equal(init?.body, "{}");
    assert.equal(init?.credentials, "include");
    return jsonResponse(200, {
      ok: true,
      start: "2026-06-01",
      end: "2026-06-28",
      created_count: 0,
      skipped_count: 12,
      created: [],
    });
  }, async () => {
    const result = await generateFourWeeks(connection);
    assert.equal(result.kind, "ok");
    if (result.kind === "ok") {
      assert.equal(result.value.created_count, 0);
      assert.equal(result.value.skipped_count, 12);
    }
  });
});

test("generateFourWeeks maps role denial without faking success", async () => {
  const connection = { apiBase: "http://localhost:3001", adminKey: "test-key" };
  await withFetch(async () => jsonResponse(403, { ok: false, error: "forbidden" }), async () => {
    const result = await generateFourWeeks(connection);
    assert.equal(result.kind, "error");
    if (result.kind === "error") {
      assert.equal(result.error, WRITE_FORBIDDEN_MESSAGE);
    }
  });
});

test("session detail path encodes the session id", () => {
  assert.equal(
    sessionDetailPath("a/b"),
    `${SESSIONS_PATH}/a%2Fb`,
  );
});

test("calendar day helpers reject invalid dates", () => {
  assert.throws(() => addCalendarDays("2026-02-30", 1));
  assert.throws(() => sessionListQuery("2026-06-10", "2026-06-01"));
});
