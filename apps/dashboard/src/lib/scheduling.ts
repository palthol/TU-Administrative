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
  if (status === 403) return GENERATE_FORBIDDEN_MESSAGE;
  switch (key) {
    case "forbidden":
      return GENERATE_FORBIDDEN_MESSAGE;
    case "invalid_start":
    case "invalid_end":
      return "Check the date range and try again.";
    case "end_must_be_on_or_after_start":
      return "End date must be on or after the start.";
    case "range_too_long":
      return "The range cannot exceed 28 days.";
    case "invalid_class_id":
      return "That class id is not valid.";
    case "class_inactive":
      return "That class is inactive.";
    case "class_not_found":
      return "Class not found.";
    case "session_not_found":
      return "Session not found.";
    default:
      return key ? `Unavailable: ${key}.` : fallback;
  }
}

export function isUnavailableStatus(status: number): boolean {
  return status === 0 || status === 404 || status === 501;
}
