import { isDate, localDate, type Session } from "./operator.ts";

export const SESSIONS_PATH = "/api/admin/scheduling-v2/sessions";
export const GENERATE_SESSIONS_PATH =
  "/api/admin/scheduling-v2/generate-sessions";

export const SESSION_LIST_LIMIT = 200;
export const SESSION_LIST_MAX_PAGES = 10;
export const DEFAULT_SESSION_WINDOW_DAYS = 14;
export const GENERATE_WINDOW_DAYS = 28;

export const API_UNAVAILABLE_MESSAGE = "API not available yet";
export const GENERATE_BUSY_MESSAGE = "Generation is already running.";
export const GENERATE_FORBIDDEN_MESSAGE =
  "Finance can read this list, not generate sessions.";
export const WRITE_FORBIDDEN_MESSAGE =
  "Your staff role cannot change this.";
export const BOOKINGS_PATH_SUFFIX = "/bookings";
export const CREDITS_PATH_SUFFIX = "/credits";
export const ATTENDANCE_REPORT_PATH =
  "/api/admin/scheduling-v2/reports/attendance";
export const PARTICIPANT_REPORT_PATH =
  "/api/admin/scheduling-v2/reports/participants";
export const ATTENDANCE_REPORT_MAX_DAYS = 92;
export const EARLY_CANCEL_HOURS = 3;
export const SESSION_CONTENT_PATH = "/api/admin/scheduling-v2/session-content";
export const NOTES_MAX_LENGTH = 8000;
export const SHARED_KEY_NOTES_MESSAGE =
  "This workspace is using the shared operator key, not a personal staff id (AUTH-1 is not issued). Notes still save; they will not be attributed to a person until a personal owner key is issued.";
export const ACTOR_REQUIRED_MESSAGE =
  "This API needs a personal staff id to save notes. Sign in with a personal owner key (AUTH-1) instead of the shared operator key.";

export type ScheduledSession = Session & {
  class_id: string | null;
  notes: string | null;
  capacity: number | null;
  booked_count: number | null;
  occupied_count: number | null;
  open_count: number | null;
  waitlist_count: number | null;
};

export type SessionWindow = { start: string; end: string };

export type GenerateSessionsResult = {
  start: string;
  end: string;
  created_count: number;
  skipped_count: number;
};

export type SchedulingResult<T> =
  | { kind: "ok"; value: T }
  | { kind: "unavailable" }
  | { kind: "error"; error: string }
  | { kind: "aborted" };

export type GenerateStatus =
  | { phase: "idle" }
  | { phase: "pending" }
  | { phase: "success"; result: GenerateSessionsResult }
  | { phase: "error"; error: string };

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function asNullableString(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

export function asNonNegativeInt(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value) && value >= 0) {
    return value;
  }
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    return Number(value);
  }
  return null;
}

export function addCalendarDays(day: string, days: number): string {
  if (!isDate(day)) throw new Error("Choose a valid class date.");
  const next = new Date(`${day}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
}

export function defaultSessionWindow(today: string): SessionWindow {
  if (!isDate(today)) throw new Error("Choose a valid class date.");
  return {
    start: today,
    end: addCalendarDays(today, DEFAULT_SESSION_WINDOW_DAYS - 1),
  };
}

export function windowLengthDays(start: string, end: string): number {
  if (!isDate(start) || !isDate(end) || start > end) {
    throw new Error("Choose a valid date range.");
  }
  const from = Date.parse(`${start}T12:00:00Z`);
  const to = Date.parse(`${end}T12:00:00Z`);
  return Math.round((to - from) / 86_400_000) + 1;
}

export function shiftSessionWindow(
  start: string,
  end: string,
  direction: -1 | 1,
): SessionWindow {
  const length = windowLengthDays(start, end);
  return {
    start: addCalendarDays(start, direction * length),
    end: addCalendarDays(end, direction * length),
  };
}

export function utcQueryEnd(end: string): string {
  return addCalendarDays(end, 1);
}

export function sessionListQuery(
  start: string,
  end: string,
  offset = 0,
): string {
  if (!isDate(start) || !isDate(end)) {
    throw new Error("Choose a valid date range.");
  }
  if (start > end) throw new Error("End date must be on or after the start.");
  return `${SESSIONS_PATH}?${new URLSearchParams({
    start,
    end: utcQueryEnd(end),
    include_cancelled: "true",
    limit: String(SESSION_LIST_LIMIT),
    offset: String(offset),
  })}`;
}

export function sessionDetailPath(sessionId: string): string {
  return `${SESSIONS_PATH}/${encodeURIComponent(sessionId)}`;
}

export function parseScheduledSession(
  raw: unknown,
): ScheduledSession | null {
  const row = asRecord(raw);
  if (!row) return null;
  const id = asString(row.id);
  const startsAt = asString(row.starts_at);
  const endsAt = asString(row.ends_at);
  if (!id || !startsAt || !endsAt) return null;
  if (!Number.isFinite(Date.parse(startsAt))) return null;
  return {
    id,
    starts_at: startsAt,
    ends_at: endsAt,
    session_label: asNullableString(row.session_label),
    cancelled_at: asNullableString(row.cancelled_at),
    class_id: asNullableString(row.class_id),
    notes: asNullableString(row.notes),
    capacity: asNonNegativeInt(row.capacity),
    booked_count: asNonNegativeInt(row.booked_count),
    occupied_count: asNonNegativeInt(row.occupied_count),
    open_count: asNonNegativeInt(row.open_count),
    waitlist_count: asNonNegativeInt(row.waitlist_count),
  };
}

export function sessionsInRange(
  rows: ScheduledSession[],
  start: string,
  end: string,
): ScheduledSession[] {
  return rows
    .filter((row) => {
      const day = localDate(new Date(row.starts_at));
      return day >= start && day <= end;
    })
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
}

export function groupSessionsByLocalDate(
  rows: ScheduledSession[],
): Array<{ day: string; sessions: ScheduledSession[] }> {
  const groups: Array<{ day: string; sessions: ScheduledSession[] }> = [];
  for (const session of rows) {
    const day = localDate(new Date(session.starts_at));
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.sessions.push(session);
    else groups.push({ day, sessions: [session] });
  }
  return groups;
}

export function countLabel(value: number | null): string {
  return value == null ? "Unavailable" : String(value);
}

export function seatSummary(session: ScheduledSession): string {
  const booked = countLabel(session.booked_count);
  const capacity = countLabel(session.capacity);
  const waitlist = countLabel(session.waitlist_count);
  return `${booked} booked / ${capacity} · ${waitlist} waitlist`;
}

export function parseGenerateSessionsResult(
  raw: unknown,
): GenerateSessionsResult | null {
  const row = asRecord(raw);
  if (!row) return null;
  const start = asString(row.start);
  const end = asString(row.end);
  const created = asNonNegativeInt(row.created_count);
  const skipped = asNonNegativeInt(row.skipped_count);
  if (!start || !end || created == null || skipped == null) return null;
  return {
    start,
    end,
    created_count: created,
    skipped_count: skipped,
  };
}

export function generateResultMessage(result: GenerateSessionsResult): string {
  const window = `${result.start} through ${result.end}`;
  if (result.created_count > 0 && result.skipped_count > 0) {
    return `Created ${result.created_count} sessions. ${result.skipped_count} already existed. ${window}.`;
  }
  if (result.created_count > 0) {
    return `Created ${result.created_count} sessions. ${window}.`;
  }
  if (result.skipped_count > 0) {
    return `No new sessions. ${result.skipped_count} already existed. ${window}.`;
  }
  return `No sessions to create. ${window}.`;
}

export function canGenerateSessions(role: string | null | undefined): boolean {
  return role !== "finance";
}

export function beginGenerate(status: GenerateStatus): GenerateStatus | null {
  if (status.phase === "pending") return null;
  return { phase: "pending" };
}

export function schedulingErrorMessage(
  status: number,
  data: unknown,
  fallback: string,
): string {
  const key = asString(asRecord(data)?.error);
  if (status === 403 && key === "csrf_failed") {
    return "This request could not be verified. Refresh the page and try again.";
  }
  if (status === 403 || key === "forbidden") return WRITE_FORBIDDEN_MESSAGE;
  switch (key) {
    case "invalid_start":
    case "invalid_end":
    case "invalid_from":
    case "invalid_to":
      return "Check the date range and try again.";
    case "end_must_be_on_or_after_start":
      return "End date must be on or after the start.";
    case "range_too_long":
      return "That date range is too long.";
    case "invalid_class_id":
      return "That class id is not valid.";
    case "class_inactive":
      return "That class is inactive.";
    case "class_not_found":
      return "Class not found.";
    case "session_not_found":
      return "Session not found.";
    case "booking_not_found":
      return "Booking not found.";
    case "participant_not_found":
      return "Participant not found.";
    case "already_booked":
      return "Already booked for this session.";
    case "booking_closed":
      return "This session is not open for that action.";
    case "no_credit":
      return "No class credits remaining. Use staff override to book without a hold.";
    case "not_booked":
      return "That booking is not in a booked state.";
    case "capacity_not_configured":
      return "This session has no capacity set.";
    case "invalid_participant_id":
      return "That participant id is not valid.";
    case "invalid_booking_id":
      return "That booking id is not valid.";
    case "invalid_quantity":
      return "Quantity must be a non-zero whole number.";
    case "invalid_reason":
      return "Enter a reason between 1 and 500 characters.";
    case "invalid_week_start":
      return "Week start must be an Eastern Monday (YYYY-MM-DD).";
    case "content_not_found":
      return "No notes saved for this session.";
    case "already_exists":
      return "Notes already exist for this session.";
    case "invalid_notes":
      return "Notes must be 8,000 characters or fewer.";
    case "invalid_visibility":
      return "Visibility must be staff, members, or public.";
    case "no_updates":
      return "No note changes to save.";
    case "actor_required":
    case "staff_user_required":
    case "staff_id_required":
      return ACTOR_REQUIRED_MESSAGE;
    default:
      return key ? `Unavailable: ${key}.` : fallback;
  }
}

export function isUnavailableStatus(status: number): boolean {
  return status === 0 || status === 404 || status === 501;
}

export const BOOKING_STATUSES = [
  "booked",
  "waitlisted",
  "attended",
  "no_show",
  "cancelled",
  "late_cancelled",
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];
export const CREDIT_STATES = ["none", "held", "consumed", "released"] as const;
export type CreditState = (typeof CREDIT_STATES)[number];
export const CREDIT_MODES = ["limited", "unlimited", "none"] as const;
export type CreditMode = (typeof CREDIT_MODES)[number];

export type BookingParticipant = {
  id: string;
  full_name: string | null;
  email: string | null;
  is_placeholder: boolean;
};

export type SessionBooking = {
  id: string;
  session_id: string;
  participant_id: string;
  status: BookingStatus;
  credit_state: CreditState;
  created_at: string | null;
  updated_at: string | null;
  cancelled_at: string | null;
  checked_in_at: string | null;
  no_show_at: string | null;
  promoted_at: string | null;
  created_by: string | null;
  booked_by: string | null;
  cancelled_by: string | null;
  checked_in_by: string | null;
  no_show_by: string | null;
  participant: BookingParticipant | null;
};

export type SessionRoster = {
  session_id: string;
  capacity: number | null;
  occupied_count: number | null;
  booked_count: number | null;
  waitlist_count: number | null;
  rows: SessionBooking[];
};

export type CheckInResult = {
  booking: SessionBooking;
  waiver_warning: boolean;
};

export type CancelResult = {
  booking: SessionBooking;
  promoted: SessionBooking | null;
};

export type ClassCredits = {
  participant_id: string;
  week_start: string;
  kind: string | null;
  mode: CreditMode;
  weekly_limit: number | null;
  adjustments: number | null;
  held: number | null;
  consumed: number | null;
  spent: number | null;
  remaining: number | null;
  entitlement_id: string | null;
  applies_to: string | null;
  access_override: boolean;
};

export type CreditAdjustment = {
  id: string;
  participant_id: string;
  quantity: number;
  reason: string;
  week_start: string | null;
  issued_at: string | null;
  issued_by: string | null;
};

export type CreditAdjustResult = {
  adjustment: CreditAdjustment;
  credits: ClassCredits;
};

export type AttendanceSessionRow = {
  session_id: string;
  starts_at: string;
  ends_at: string;
  session_label: string | null;
  class_id: string | null;
  cancelled_at: string | null;
  booked: number | null;
  checked_in: number | null;
  no_shows: number | null;
  late_cancels: number | null;
};

export type AttendanceParticipantRow = {
  participant_id: string;
  full_name: string | null;
  email: string | null;
  classes_attended: number | null;
  credits_used: number | null;
};

export type AttendanceReport<T> = {
  from: string;
  to: string;
  rows: T[];
};

function asEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
): T | null {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : null;
}

export function sessionBookingsPath(sessionId: string): string {
  return `${sessionDetailPath(sessionId)}${BOOKINGS_PATH_SUFFIX}`;
}

export function bookingActionPath(
  bookingId: string,
  action: "cancel" | "check-in" | "no-show",
): string {
  return `/api/admin/scheduling-v2/bookings/${encodeURIComponent(bookingId)}/${action}`;
}

export function participantCreditsPath(
  participantId: string,
  options: { sessionId?: string; weekStart?: string } = {},
): string {
  const query = new URLSearchParams();
  if (options.sessionId) query.set("session_id", options.sessionId);
  if (options.weekStart) query.set("week_start", options.weekStart);
  const suffix = query.toString() ? `?${query}` : "";
  return `/api/admin/scheduling-v2/participants/${encodeURIComponent(participantId)}/credits${suffix}`;
}

export function participantCreditsAdjustPath(participantId: string): string {
  return `/api/admin/scheduling-v2/participants/${encodeURIComponent(participantId)}/credits/adjust`;
}

export function attendanceReportPath(from: string, to: string): string {
  return `${ATTENDANCE_REPORT_PATH}?${new URLSearchParams({ from, to })}`;
}

export function participantReportPath(from: string, to: string): string {
  return `${PARTICIPANT_REPORT_PATH}?${new URLSearchParams({ from, to })}`;
}

export function parseBookingParticipant(
  raw: unknown,
): BookingParticipant | null {
  const row = asRecord(raw);
  if (!row) return null;
  const id = asString(row.id);
  if (!id) return null;
  return {
    id,
    full_name: asNullableString(row.full_name),
    email: asNullableString(row.email),
    is_placeholder: row.is_placeholder === true,
  };
}

export function parseSessionBooking(raw: unknown): SessionBooking | null {
  const row = asRecord(raw);
  if (!row) return null;
  const id = asString(row.id);
  const sessionId = asString(row.session_id);
  const participantId = asString(row.participant_id);
  const status = asEnum(row.status, BOOKING_STATUSES);
  const creditState = asEnum(row.credit_state, CREDIT_STATES) ?? "none";
  if (!id || !sessionId || !participantId || !status) return null;
  return {
    id,
    session_id: sessionId,
    participant_id: participantId,
    status,
    credit_state: creditState,
    created_at: asNullableString(row.created_at),
    updated_at: asNullableString(row.updated_at),
    cancelled_at: asNullableString(row.cancelled_at),
    checked_in_at: asNullableString(row.checked_in_at),
    no_show_at: asNullableString(row.no_show_at),
    promoted_at: asNullableString(row.promoted_at),
    created_by: asNullableString(row.created_by),
    booked_by: asNullableString(row.booked_by),
    cancelled_by: asNullableString(row.cancelled_by),
    checked_in_by: asNullableString(row.checked_in_by),
    no_show_by: asNullableString(row.no_show_by),
    participant: parseBookingParticipant(row.participant),
  };
}

export function parseSessionRoster(raw: unknown): SessionRoster | null {
  const row = asRecord(raw);
  if (!row || !Array.isArray(row.rows)) return null;
  const sessionId = asString(row.session_id);
  if (!sessionId) return null;
  return {
    session_id: sessionId,
    capacity: asNonNegativeInt(row.capacity),
    occupied_count: asNonNegativeInt(row.occupied_count),
    booked_count: asNonNegativeInt(row.booked_count),
    waitlist_count: asNonNegativeInt(row.waitlist_count),
    rows: row.rows
      .map(parseSessionBooking)
      .filter((booking): booking is SessionBooking => booking !== null),
  };
}

export function parseCheckInResult(raw: unknown): CheckInResult | null {
  const row = asRecord(raw);
  if (!row) return null;
  const booking = parseSessionBooking(row.booking);
  if (!booking) return null;
  return { booking, waiver_warning: row.waiver_warning === true };
}

export function parseCancelResult(raw: unknown): CancelResult | null {
  const row = asRecord(raw);
  if (!row) return null;
  const booking = parseSessionBooking(row.booking);
  if (!booking) return null;
  return {
    booking,
    promoted: row.promoted ? parseSessionBooking(row.promoted) : null,
  };
}

export function parseClassCredits(raw: unknown): ClassCredits | null {
  const row = asRecord(raw);
  const credits = asRecord(row?.credits) ?? row;
  if (!credits) return null;
  const participantId = asString(credits.participant_id);
  const weekStart = asString(credits.week_start);
  const mode = asEnum(credits.mode, CREDIT_MODES);
  if (!participantId || !weekStart || !mode) return null;
  return {
    participant_id: participantId,
    week_start: weekStart,
    kind: asNullableString(credits.kind),
    mode,
    weekly_limit: asNonNegativeInt(credits.weekly_limit),
    adjustments: asNonNegativeInt(credits.adjustments),
    held: asNonNegativeInt(credits.held),
    consumed: asNonNegativeInt(credits.consumed),
    spent: asNonNegativeInt(credits.spent),
    remaining:
      mode === "unlimited" ? null : asNonNegativeInt(credits.remaining),
    entitlement_id: asNullableString(credits.entitlement_id),
    applies_to: asNullableString(credits.applies_to),
    access_override: credits.access_override === true,
  };
}

export function parseCreditAdjustResult(
  raw: unknown,
): CreditAdjustResult | null {
  const row = asRecord(raw);
  if (!row) return null;
  const credits = parseClassCredits(row);
  const adjustmentRow = asRecord(row.adjustment);
  if (!credits || !adjustmentRow) return null;
  const id = asString(adjustmentRow.id);
  const participantId = asString(adjustmentRow.participant_id);
  const quantity =
    typeof adjustmentRow.quantity === "number" &&
    Number.isInteger(adjustmentRow.quantity)
      ? adjustmentRow.quantity
      : null;
  const reason = asString(adjustmentRow.reason);
  if (!id || !participantId || quantity == null || !reason) return null;
  return {
    adjustment: {
      id,
      participant_id: participantId,
      quantity,
      reason,
      week_start: asNullableString(adjustmentRow.week_start),
      issued_at: asNullableString(adjustmentRow.issued_at),
      issued_by: asNullableString(adjustmentRow.issued_by),
    },
    credits,
  };
}

export function parseAttendanceSessionRow(
  raw: unknown,
): AttendanceSessionRow | null {
  const row = asRecord(raw);
  if (!row) return null;
  const sessionId = asString(row.session_id);
  const startsAt = asString(row.starts_at);
  const endsAt = asString(row.ends_at);
  if (!sessionId || !startsAt || !endsAt) return null;
  return {
    session_id: sessionId,
    starts_at: startsAt,
    ends_at: endsAt,
    session_label: asNullableString(row.session_label),
    class_id: asNullableString(row.class_id),
    cancelled_at: asNullableString(row.cancelled_at),
    booked: asNonNegativeInt(row.booked),
    checked_in: asNonNegativeInt(row.checked_in),
    no_shows: asNonNegativeInt(row.no_shows),
    late_cancels: asNonNegativeInt(row.late_cancels),
  };
}

export function parseAttendanceParticipantRow(
  raw: unknown,
): AttendanceParticipantRow | null {
  const row = asRecord(raw);
  if (!row) return null;
  const participantId = asString(row.participant_id);
  if (!participantId) return null;
  return {
    participant_id: participantId,
    full_name: asNullableString(row.full_name),
    email: asNullableString(row.email),
    classes_attended: asNonNegativeInt(row.classes_attended),
    credits_used: asNonNegativeInt(row.credits_used),
  };
}

export function parseAttendanceReport<T>(
  raw: unknown,
  parseRow: (row: unknown) => T | null,
): AttendanceReport<T> | null {
  const row = asRecord(raw);
  if (!row || !Array.isArray(row.rows)) return null;
  const from = asString(row.from);
  const to = asString(row.to);
  if (!from || !to) return null;
  return {
    from,
    to,
    rows: row.rows.map(parseRow).filter((item): item is T => item !== null),
  };
}

export function defaultAttendanceWindow(today: string): SessionWindow {
  return {
    start: addCalendarDays(today, -(DEFAULT_SESSION_WINDOW_DAYS - 1)),
    end: today,
  };
}

export function attendanceRangeError(from: string, to: string): string | null {
  if (!isDate(from) || !isDate(to)) return "Enter valid dates.";
  if (from > to) return "End date must be on or after the start.";
  if (windowLengthDays(from, to) > ATTENDANCE_REPORT_MAX_DAYS) {
    return "Attendance reports cover at most 92 days.";
  }
  return null;
}

export function bookingDisplayName(booking: SessionBooking): string {
  return booking.participant?.full_name?.trim() || "Name not returned";
}

export function bookingStatusLabel(status: BookingStatus): string {
  switch (status) {
    case "booked":
      return "Booked";
    case "waitlisted":
      return "Waitlisted";
    case "attended":
      return "Checked in";
    case "no_show":
      return "No-show";
    case "cancelled":
      return "Cancelled";
    case "late_cancelled":
      return "Late cancel";
  }
}

export function creditStateLabel(state: CreditState): string {
  switch (state) {
    case "none":
      return "No credit hold";
    case "held":
      return "Credit held";
    case "consumed":
      return "Credit consumed";
    case "released":
      return "Credit released";
  }
}

export function sessionIsFull(roster: Pick<SessionRoster, "capacity" | "occupied_count">): boolean {
  return (
    roster.capacity != null &&
    roster.occupied_count != null &&
    roster.occupied_count >= roster.capacity
  );
}

export function needsCreditOverride(credits: ClassCredits): boolean {
  return (
    credits.mode === "limited" &&
    !credits.access_override &&
    credits.remaining === 0
  );
}

export function creditSummary(credits: ClassCredits): string {
  const reset = `Monday ET reset · week of ${credits.week_start}`;
  if (credits.access_override) {
    return `Access override · books without a hold · ${reset}`;
  }
  if (credits.mode === "unlimited") {
    return `Unlimited · ${reset}`;
  }
  if (credits.mode === "none") {
    return `No class credits · ${reset}`;
  }
  const remaining = countLabel(credits.remaining);
  const limit = countLabel(credits.weekly_limit);
  const held = countLabel(credits.held);
  const consumed = countLabel(credits.consumed);
  return `${remaining} of ${limit} remaining · ${held} held · ${consumed} consumed · ${reset}`;
}

export function cancelTiming(
  startsAt: string,
  now = new Date(),
): "early" | "late" {
  const start = Date.parse(startsAt);
  if (!Number.isFinite(start)) return "late";
  const hours = (start - now.getTime()) / 3_600_000;
  return hours > EARLY_CANCEL_HOURS ? "early" : "late";
}

export function cancelCreditNote(startsAt: string, now = new Date()): string {
  return cancelTiming(startsAt, now) === "early"
    ? "More than 3 hours before start. A held credit will be released."
    : "Inside 3 hours of start, or after start. A held credit will be consumed.";
}

export function noShowAvailable(startsAt: string, now = new Date()): boolean {
  const start = Date.parse(startsAt);
  return Number.isFinite(start) && now.getTime() >= start;
}

export function bookResultMessage(booking: SessionBooking): string {
  if (booking.status === "waitlisted") {
    return "Waitlisted. Credit is not held until this person is promoted.";
  }
  if (booking.credit_state === "held") {
    return "Booked. One class credit is held.";
  }
  return "Booked.";
}

export function checkInResultMessage(result: CheckInResult): string {
  return result.waiver_warning
    ? "Checked in. No signed waiver on file — check-in still recorded."
    : "Checked in.";
}

export function validateCreditAdjustment(
  quantity: string,
  reason: string,
): string | null {
  const trimmed = reason.trim();
  if (!trimmed) return "Enter a reason.";
  if (trimmed.length > 500) return "Reason must be 500 characters or fewer.";
  if (!/^-?\d+$/.test(quantity.trim()) || Number(quantity) === 0) {
    return "Quantity must be a non-zero whole number.";
  }
  return null;
}

export const CONTENT_VISIBILITIES = ["staff", "members", "public"] as const;
export type ContentVisibility = (typeof CONTENT_VISIBILITIES)[number];

export type SessionContent = {
  id: string;
  session_id: string;
  notes: string | null;
  video_url: string | null;
  visibility: ContentVisibility;
  created_at: string | null;
  updated_at: string | null;
};

export function sessionContentPath(sessionId: string): string {
  return `${sessionDetailPath(sessionId)}/content`;
}

export function sessionContentListQuery(sessionId: string): string {
  return `${SESSION_CONTENT_PATH}?${new URLSearchParams({
    session_id: sessionId,
    limit: "50",
  })}`;
}

export function parseSessionContent(raw: unknown): SessionContent | null {
  const row = asRecord(raw);
  if (!row) return null;
  const id = asString(row.id);
  const sessionId = asString(row.session_id);
  if (!id || !sessionId) return null;
  const visibility = asEnum(row.visibility, CONTENT_VISIBILITIES) ?? "staff";
  return {
    id,
    session_id: sessionId,
    notes: asNullableString(row.notes),
    video_url: asNullableString(row.video_url),
    visibility,
    created_at: asNullableString(row.created_at),
    updated_at: asNullableString(row.updated_at),
  };
}

export function parseSessionContentList(raw: unknown): SessionContent[] | null {
  const row = asRecord(raw);
  if (!row || !Array.isArray(row.rows)) return null;
  return row.rows
    .map(parseSessionContent)
    .filter((item): item is SessionContent => item !== null);
}

export function validateSessionNotes(notes: string): string | null {
  if (notes.trim().length > NOTES_MAX_LENGTH) {
    return "Notes must be 8,000 characters or fewer.";
  }
  return null;
}

export function usesSharedOperatorKey(staff: {
  id?: string | null;
  auth_method?: string | null;
}): boolean {
  if (staff.auth_method === "legacy_shared_key") return true;
  if (staff.auth_method === "staff_key" && staff.id) return false;
  return !staff.id;
}
