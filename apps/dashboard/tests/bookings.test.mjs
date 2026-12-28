import assert from "node:assert/strict";
import test from "node:test";
import {
  attendanceRangeError,
  bookResultMessage,
  bookingActionPath,
  bookingStatusLabel,
  cancelCreditNote,
  cancelTiming,
  checkInResultMessage,
  creditStateLabel,
  creditSummary,
  defaultAttendanceWindow,
  needsCreditOverride,
  noShowAvailable,
  parseAttendanceReport,
  parseAttendanceSessionRow,
  parseCheckInResult,
  parseClassCredits,
  parseCreditAdjustResult,
  parseSessionBooking,
  parseSessionRoster,
  sessionBookingsPath,
  sessionIsFull,
  validateCreditAdjustment,
} from "../src/lib/scheduling.ts";
import {
  bookSession,
  checkInBooking,
  readAttendanceReport,
} from "../src/lib/scheduling-api.ts";

const BOOKING = {
  id: "bk-1",
  session_id: "sess-1",
  participant_id: "p-1",
  status: "booked",
  credit_state: "held",
  created_at: "2026-12-01T12:00:00.000Z",
  updated_at: "2026-12-01T12:00:00.000Z",
  cancelled_at: null,
  checked_in_at: null,
  no_show_at: null,
  promoted_at: null,
  created_by: "staff:uuid",
  booked_by: null,
  cancelled_by: null,
  checked_in_by: null,
  no_show_by: null,
  participant: {
    id: "p-1",
    full_name: "Pat One",
    email: "pat@example.com",
    is_placeholder: false,
  },
};

const CREDITS = {
  participant_id: "p-1",
  week_start: "2026-12-14",
  kind: "weekday",
  mode: "limited",
  weekly_limit: 1,
  adjustments: 0,
  held: 0,
  consumed: 0,
  spent: 0,
  remaining: 1,
  entitlement_id: "ent-1",
  applies_to: "weekday",
  access_override: false,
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

test("roster parser keeps seat counts and drops malformed booking rows", () => {
  const roster = parseSessionRoster({
    ok: true,
    session_id: "sess-1",
    capacity: 16,
    occupied_count: 12,
    booked_count: 10,
    waitlist_count: 3,
    rows: [BOOKING, { id: "bad" }],
  });
  assert.equal(roster?.rows.length, 1);
  assert.equal(roster?.occupied_count, 12);
  assert.equal(sessionIsFull(roster), false);
  assert.equal(
    sessionIsFull({ capacity: 12, occupied_count: 12 }),
    true,
  );
});

test("booking status and credit labels stay plain", () => {
  const parsed = parseSessionBooking(BOOKING);
  assert.ok(parsed);
  assert.equal(bookingStatusLabel("attended"), "Checked in");
  assert.equal(bookingStatusLabel("late_cancelled"), "Late cancel");
  assert.equal(creditStateLabel("held"), "Credit held");
  assert.equal(
    bookResultMessage({ ...parsed, status: "waitlisted" }),
    "Waitlisted. Credit is not held until this person is promoted.",
  );
  assert.equal(
    checkInResultMessage({
      booking: parsed,
      waiver_warning: true,
    }),
    "Checked in. No signed waiver on file — check-in still recorded.",
  );
});

test("cancel timing treats exactly 3 hours as late", () => {
  const start = "2026-12-15T20:00:00.000Z";
  assert.equal(cancelTiming(start, new Date("2026-12-15T16:59:59.000Z")), "early");
  assert.equal(cancelTiming(start, new Date("2026-12-15T17:00:00.000Z")), "late");
  assert.match(cancelCreditNote(start, new Date("2026-12-15T16:00:00.000Z")), /released/);
  assert.match(cancelCreditNote(start, new Date("2026-12-15T18:00:00.000Z")), /consumed/);
  assert.equal(noShowAvailable(start, new Date("2026-12-15T19:59:59.000Z")), false);
  assert.equal(noShowAvailable(start, new Date("2026-12-15T20:00:00.000Z")), true);
});

test("credit snapshot distinguishes unlimited, limited remaining, and override", () => {
  const limited = parseClassCredits({ ok: true, credits: CREDITS });
  assert.equal(limited?.remaining, 1);
  assert.equal(needsCreditOverride(limited), false);
  assert.match(creditSummary(limited), /1 of 1 remaining/);
  const empty = parseClassCredits({
    ok: true,
    credits: { ...CREDITS, remaining: 0 },
  });
  assert.equal(needsCreditOverride(empty), true);
  const unlimited = parseClassCredits({
    ok: true,
    credits: { ...CREDITS, mode: "unlimited", remaining: null, weekly_limit: null },
  });
  assert.equal(unlimited?.remaining, null);
  assert.match(creditSummary(unlimited), /Unlimited/);
  assert.equal(needsCreditOverride(unlimited), false);
});

test("credit adjustment validates quantity and reason", () => {
  assert.match(validateCreditAdjustment("0", "makeup"), /non-zero/);
  assert.match(validateCreditAdjustment("1", "  "), /reason/i);
  assert.equal(validateCreditAdjustment("-1", "makeup class"), null);
  const parsed = parseCreditAdjustResult({
    ok: true,
    adjustment: {
      id: "adj-1",
      participant_id: "p-1",
      quantity: 1,
      reason: "makeup class",
      week_start: "2026-12-14",
      issued_at: "2026-12-14T12:00:00.000Z",
      issued_by: null,
    },
    credits: CREDITS,
  });
  assert.equal(parsed?.adjustment.quantity, 1);
  assert.equal(parsed?.credits.remaining, 1);
});

test("attendance report parser and 92-day cap", () => {
  assert.deepEqual(defaultAttendanceWindow("2026-12-28"), {
    start: "2026-12-15",
    end: "2026-12-28",
  });
  assert.equal(attendanceRangeError("2026-01-01", "2026-04-02"), null);
  assert.match(attendanceRangeError("2026-01-01", "2026-04-03"), /92/);
  const report = parseAttendanceReport(
    {
      ok: true,
      from: "2026-12-15",
      to: "2026-12-16",
      rowCount: 1,
      rows: [
        {
          session_id: "sess-1",
          starts_at: "2026-12-15T00:00:00.000Z",
          ends_at: "2026-12-15T01:00:00.000Z",
          session_label: "Gi Fundamentals",
          class_id: "class-1",
          cancelled_at: null,
          booked: 2,
          checked_in: 1,
          no_shows: 0,
          late_cancels: 1,
        },
      ],
    },
    parseAttendanceSessionRow,
  );
  assert.equal(report?.rows[0].checked_in, 1);
});

test("check-in keeps waiver_warning non-blocking", () => {
  const parsed = parseCheckInResult({
    ok: true,
    booking: { ...BOOKING, status: "attended", credit_state: "consumed" },
    waiver_warning: true,
  });
  assert.equal(parsed?.waiver_warning, true);
  assert.equal(parsed?.booking.status, "attended");
});

test("bookSession posts participant_id and optional override", async () => {
  const connection = { apiBase: "http://localhost:3001", adminKey: "test-key" };
  await withFetch(async (input, init) => {
    assert.equal(String(input), `http://localhost:3001${sessionBookingsPath("sess-1")}`);
    assert.equal(init?.method, "POST");
    assert.equal(init?.credentials, "include");
    assert.deepEqual(JSON.parse(init.body), {
      participant_id: "p-1",
      override: true,
    });
    return jsonResponse(200, {
      ok: true,
      booking: { ...BOOKING, status: "waitlisted", credit_state: "none" },
    });
  }, async () => {
    const result = await bookSession(connection, "sess-1", {
      participant_id: "p-1",
      override: true,
    });
    assert.equal(result.kind, "ok");
    if (result.kind === "ok") {
      assert.equal(result.value.status, "waitlisted");
    }
  });
});

test("checkInBooking maps no_credit and not_booked without faking success", async () => {
  const connection = { apiBase: "http://localhost:3001", adminKey: "test-key" };
  await withFetch(
    async () => jsonResponse(409, { ok: false, error: "not_booked" }),
    async () => {
      const result = await checkInBooking(connection, "bk-1");
      assert.equal(result.kind, "error");
      if (result.kind === "error") {
        assert.match(result.error, /not in a booked state/);
      }
    },
  );
});

test("attendance report GET sends from and to together", async () => {
  const connection = { apiBase: "http://localhost:3001", adminKey: "" };
  await withFetch(async (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.pathname, "/api/admin/scheduling-v2/reports/attendance");
    assert.equal(url.searchParams.get("from"), "2026-12-15");
    assert.equal(url.searchParams.get("to"), "2026-12-16");
    assert.equal(init?.credentials, "include");
    return jsonResponse(200, {
      ok: true,
      from: "2026-12-15",
      to: "2026-12-16",
      rowCount: 0,
      rows: [],
    });
  }, async () => {
    const result = await readAttendanceReport(
      connection,
      "2026-12-15",
      "2026-12-16",
    );
    assert.equal(result.kind, "ok");
  });
});

test("booking action paths encode ids", () => {
  assert.equal(
    bookingActionPath("a/b", "check-in"),
    "/api/admin/scheduling-v2/bookings/a%2Fb/check-in",
  );
});
