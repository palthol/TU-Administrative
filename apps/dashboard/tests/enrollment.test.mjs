import assert from "node:assert/strict";
import test from "node:test";
import {
  ALREADY_ENROLLED_MESSAGE,
  API_UNAVAILABLE_MESSAGE,
  CALENDAR_MONTH_LABEL,
  EMPTY_ENROLL_EXISTING_FORM,
  EMPTY_PLACEHOLDER_FORM,
  NEEDS_ACCOUNT_NOTE,
  NO_CHARGE_NOTE,
  PLAN_CHANGE_PATH,
  dollarsInputFromCents,
  dollarsToCents,
  enrollExistingChargeNote,
  enrolledPersonSummary,
  enrollmentBoardPath,
  enrollmentFlags,
  enrollmentPlanLabel,
  enrollmentScheduleSummary,
  enrollmentToday,
  filterBoardRows,
  formatDayOrdinal,
  parseBillingDayInput,
  planAssignmentForSelection,
  planSwapConfirmMessage,
  rowHasAccount,
  rowPlanSelectOptions,
  selectedPlanId,
  subscriptionScheduleLabel,
  toSubscriptionCreateJson,
  unenrolledMatches,
  uniqueAccounts,
  validateEnrollExistingForm,
  validatePlaceholderForm,
} from "../src/lib/enrollment.ts";
import {
  changeEnrollmentPlan,
  createEnrollmentSubscription,
  createPlaceholder,
  fetchEnrollmentBoard,
  listEnrollmentPlans,
} from "../src/lib/enrollment-api.ts";

const connection = { apiBase: "http://localhost:3001", adminKey: "test-key" };

const JORDAN = {
  participant_id: "11111111-1111-4111-8111-111111111111",
  first_name: "Jordan",
  last_name: "Blake",
  is_placeholder: true,
  placeholder_reason: "Walk-in, paperwork later",
  dob_is_placeholder: true,
  waiver_signed: false,
  account_id: "acct-blake",
  account_name: "Blake household",
  subscription: null,
};

const RILEY = {
  participant_id: "22222222-2222-4222-8222-222222222222",
  first_name: "Riley",
  last_name: "Chen",
  is_placeholder: false,
  placeholder_reason: null,
  dob_is_placeholder: false,
  waiver_signed: true,
  account_id: "acct-chen",
  account_name: "Chen household",
  subscription: {
    id: "sub-riley",
    plan_id: "plan-group",
    plan_name: "Basic Group Plan",
    status: "active",
    start_date: "2026-01-01",
    billing_day: 16,
    next_charge_date: "2026-12-16",
  },
};

const AVERY = {
  participant_id: "33333333-3333-4333-8333-333333333333",
  first_name: "Avery",
  last_name: "Patel",
  is_placeholder: false,
  placeholder_reason: null,
  dob_is_placeholder: false,
  waiver_signed: false,
  account_id: "acct-patel",
  account_name: "Patel household",
  subscription: null,
};

const QUINN = {
  participant_id: "44444444-4444-4444-8444-444444444444",
  first_name: "Quinn",
  last_name: "Morrow",
  is_placeholder: false,
  placeholder_reason: null,
  dob_is_placeholder: false,
  waiver_signed: true,
  account_id: null,
  account_name: null,
  subscription: null,
};

const BASIC_GROUP = {
  id: "plan-group",
  name: "Basic Group Plan",
  plan_category: "group",
  billing_cadence: "monthly",
  price_cents: 10000,
  is_active: true,
};

const UNLIMITED = {
  id: "plan-unlimited",
  name: "Unlimited",
  plan_category: "hybrid",
  billing_cadence: "monthly",
  price_cents: 17500,
  is_active: true,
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

test("placeholder reason is required", () => {
  const result = validatePlaceholderForm({
    ...EMPTY_PLACEHOLDER_FORM,
    first_name: "Jordan",
    last_name: "Blake",
    account_mode: "new",
    account_name: "Blake household",
  });
  assert.equal(result.ok, false);
  assert.match(result.errors.placeholder_reason, /required/i);
});

test("stand-in date of birth requires a reason", () => {
  const missing = validatePlaceholderForm({
    ...EMPTY_PLACEHOLDER_FORM,
    first_name: "Jordan",
    last_name: "Blake",
    placeholder_reason: "Walk-in, paperwork later",
    dob_is_placeholder: true,
    date_of_birth: "2012-01-01",
    account_mode: "new",
    account_name: "Blake household",
  });
  assert.equal(missing.ok, false);
  assert.match(missing.errors.dob_placeholder_reason, /stand-in/i);

  const missingDate = validatePlaceholderForm({
    ...EMPTY_PLACEHOLDER_FORM,
    first_name: "Jordan",
    last_name: "Blake",
    placeholder_reason: "Walk-in, paperwork later",
    dob_is_placeholder: true,
    dob_placeholder_reason: "Family did not know the date",
    account_mode: "new",
    account_name: "Blake household",
  });
  assert.equal(missingDate.ok, false);
  assert.match(missingDate.errors.date_of_birth, /required/i);
});

test("valid placeholder form sends stand-in flags and omits empty optionals", () => {
  const result = validatePlaceholderForm({
    ...EMPTY_PLACEHOLDER_FORM,
    first_name: " Jordan ",
    last_name: "Blake",
    placeholder_reason: "Walk-in, paperwork later",
    dob_is_placeholder: true,
    date_of_birth: "2012-01-01",
    dob_placeholder_reason: "Family did not know the date",
    account_mode: "new",
    account_name: "Blake household",
    email: "jordan.blake@tu-test.invalid",
    plan_id: "plan-group",
    start_date: "2026-12-01",
  });
  assert.equal(result.ok, true);
  assert.deepEqual(result.body, {
    first_name: "Jordan",
    last_name: "Blake",
    placeholder_reason: "Walk-in, paperwork later",
    email: "jordan.blake@tu-test.invalid",
    date_of_birth: "2012-01-01",
    dob_is_placeholder: true,
    dob_placeholder_reason: "Family did not know the date",
    account_name: "Blake household",
    plan_id: "plan-group",
    start_date: "2026-12-01",
    create_initial_charge: false,
  });
  assert.equal("phone" in result.body, false);
  assert.equal("account_id" in result.body, false);
});

test("enroll-existing validation requires a person and a plan", () => {
  const empty = validateEnrollExistingForm(EMPTY_ENROLL_EXISTING_FORM);
  assert.equal(empty.ok, false);
  assert.match(empty.errors.participant_id, /person/i);
  assert.match(empty.errors.plan_id, /plan/i);

  const ok = validateEnrollExistingForm({
    ...EMPTY_ENROLL_EXISTING_FORM,
    participant_id: AVERY.participant_id,
    account_id: AVERY.account_id,
    plan_id: BASIC_GROUP.id,
    start_date: "2026-12-01",
  });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.body, {
    participant_id: AVERY.participant_id,
    plan_id: BASIC_GROUP.id,
    account_id: AVERY.account_id,
    start_date: "2026-12-01",
    create_initial_charge: false,
  });
  assert.equal("initial_payment" in ok.body, false);
  assert.equal("billing_day" in ok.body, false);
});

test("day ordinals use st nd rd th including teens and 21-23 and 31", () => {
  assert.equal(formatDayOrdinal(1), "1st");
  assert.equal(formatDayOrdinal(2), "2nd");
  assert.equal(formatDayOrdinal(3), "3rd");
  assert.equal(formatDayOrdinal(4), "4th");
  assert.equal(formatDayOrdinal(11), "11th");
  assert.equal(formatDayOrdinal(12), "12th");
  assert.equal(formatDayOrdinal(13), "13th");
  assert.equal(formatDayOrdinal(21), "21st");
  assert.equal(formatDayOrdinal(22), "22nd");
  assert.equal(formatDayOrdinal(23), "23rd");
  assert.equal(formatDayOrdinal(31), "31st");
});

test("billing day input is blank, 1-31, or invalid", () => {
  assert.deepEqual(parseBillingDayInput(""), { ok: true, value: null });
  assert.deepEqual(parseBillingDayInput(" 16 "), { ok: true, value: 16 });
  assert.deepEqual(parseBillingDayInput("1"), { ok: true, value: 1 });
  assert.deepEqual(parseBillingDayInput("31"), { ok: true, value: 31 });
  assert.equal(parseBillingDayInput("0").ok, false);
  assert.equal(parseBillingDayInput("32").ok, false);
  assert.equal(parseBillingDayInput("16.5").ok, false);
  assert.equal(parseBillingDayInput("abc").ok, false);
});

test("dollarsToCents converts plan prices without float drift", () => {
  assert.equal(dollarsToCents("100.00"), 10000);
  assert.equal(dollarsToCents("$175.00"), 17500);
  assert.equal(dollarsToCents("19.99"), 1999);
  assert.equal(dollarsToCents("0.01"), 1);
  assert.equal(dollarsToCents("0"), null);
  assert.equal(dollarsToCents(""), null);
  assert.equal(dollarsInputFromCents(10000), "100.00");
  assert.equal(dollarsInputFromCents(17500), "175.00");
});

test("schedule labels cover anniversary, next charge, and calendar month", () => {
  assert.equal(
    enrollmentScheduleSummary(16, "2026-12-16"),
    "Bills on the 16th · next Dec 16",
  );
  assert.equal(enrollmentScheduleSummary(null, "2026-12-16"), "Next Dec 16");
  assert.equal(enrollmentScheduleSummary(1, null), "Bills on the 1st");
  assert.equal(enrollmentScheduleSummary(null, null), "");
  assert.equal(
    subscriptionScheduleLabel(RILEY.subscription),
    "Bills on the 16th · next Dec 16",
  );
  assert.equal(
    subscriptionScheduleLabel({
      ...RILEY.subscription,
      billing_day: null,
      next_charge_date: null,
    }),
    CALENDAR_MONTH_LABEL,
  );
  assert.equal(
    subscriptionScheduleLabel({
      ...RILEY.subscription,
      status: "paused",
    }),
    null,
  );
});

test("enroll-existing prepaid payload omits create_initial_charge", () => {
  const prepaid = validateEnrollExistingForm({
    ...EMPTY_ENROLL_EXISTING_FORM,
    participant_id: AVERY.participant_id,
    account_id: AVERY.account_id,
    plan_id: BASIC_GROUP.id,
    start_date: "2026-12-01",
    billing_day: "16",
    first_payment_received: true,
    amount_dollars: "100.00",
    payment_method: "card",
    paid_at: "2026-12-12",
    reference: "Pay Link",
  });
  assert.equal(prepaid.ok, true);
  assert.deepEqual(prepaid.body, {
    participant_id: AVERY.participant_id,
    plan_id: BASIC_GROUP.id,
    account_id: AVERY.account_id,
    start_date: "2026-12-01",
    billing_day: 16,
    initial_payment: {
      amount_cents: 10000,
      method: "card",
      paid_at: "2026-12-12",
      reference: "Pay Link",
    },
  });
  assert.equal("create_initial_charge" in prepaid.body, false);

  const json = toSubscriptionCreateJson(prepaid.body);
  assert.equal("create_initial_charge" in json, false);
  assert.equal(json.billing_day, 16);
  assert.equal(json.initial_payment.amount_cents, 10000);

  const unchecked = validateEnrollExistingForm({
    ...EMPTY_ENROLL_EXISTING_FORM,
    participant_id: AVERY.participant_id,
    plan_id: BASIC_GROUP.id,
    billing_day: "16",
  });
  assert.equal(unchecked.ok, true);
  assert.equal(unchecked.body.create_initial_charge, false);
  assert.equal("initial_payment" in unchecked.body, false);
  assert.equal(unchecked.body.billing_day, 16);
  const uncheckedJson = toSubscriptionCreateJson(unchecked.body);
  assert.equal(uncheckedJson.create_initial_charge, false);
  assert.equal("initial_payment" in uncheckedJson, false);
});

test("enroll-existing prepaid and billing_day validation errors", () => {
  const badDay = validateEnrollExistingForm({
    ...EMPTY_ENROLL_EXISTING_FORM,
    participant_id: AVERY.participant_id,
    plan_id: BASIC_GROUP.id,
    billing_day: "32",
  });
  assert.equal(badDay.ok, false);
  assert.match(badDay.errors.billing_day, /1 to 31/i);

  const missingPrepaid = validateEnrollExistingForm({
    ...EMPTY_ENROLL_EXISTING_FORM,
    participant_id: AVERY.participant_id,
    plan_id: BASIC_GROUP.id,
    first_payment_received: true,
  });
  assert.equal(missingPrepaid.ok, false);
  assert.match(missingPrepaid.errors.amount_dollars, /amount/i);
  assert.match(missingPrepaid.errors.payment_method, /method/i);
  assert.match(missingPrepaid.errors.paid_at, /required/i);
});

test("enrolled person summary includes prepaid and schedule when returned", () => {
  assert.match(
    enrolledPersonSummary({
      first_name: "Avery",
      last_name: "Patel",
      plan_name: BASIC_GROUP.name,
    }),
    new RegExp(NO_CHARGE_NOTE),
  );
  const prepaid = enrolledPersonSummary({
    first_name: "Avery",
    last_name: "Patel",
    plan_name: BASIC_GROUP.name,
    billing_day: 16,
    next_charge_date: "2026-12-16",
    payment_id: "pay-test",
    receipt_id: "rcpt-test",
  });
  assert.match(prepaid, /First payment recorded/);
  assert.match(prepaid, /payment pay-test/);
  assert.match(prepaid, /receipt rcpt-test/);
  assert.match(prepaid, /Bills on the 16th · next Dec 16/);
  assert.equal(enrollExistingChargeNote(false), NO_CHARGE_NOTE);
  assert.match(enrollExistingChargeNote(true), /first payment/i);
});

test("board flags mark placeholders, stand-in DOB, missing waivers, and enrollment", () => {
  assert.deepEqual(enrollmentFlags(JORDAN), {
    placeholder: true,
    placeholderReason: "Walk-in, paperwork later",
    dobStandIn: true,
    noWaiver: true,
    enrolled: false,
  });
  assert.equal(enrollmentPlanLabel(JORDAN), "Not enrolled");
  assert.deepEqual(enrollmentFlags(RILEY), {
    placeholder: false,
    placeholderReason: null,
    dobStandIn: false,
    noWaiver: false,
    enrolled: true,
  });
  assert.equal(enrollmentPlanLabel(RILEY), "Basic Group Plan · active");
  assert.equal(enrollmentFlags(AVERY).noWaiver, true);
  assert.equal(enrollmentPlanLabel(AVERY), "Not enrolled");
});

test("board filtering uses status tabs and name search", () => {
  const rows = [JORDAN, RILEY, AVERY];
  assert.deepEqual(
    filterBoardRows(rows, "enrolled", "").map((row) => row.last_name),
    ["Chen"],
  );
  assert.deepEqual(
    filterBoardRows(rows, "unenrolled", "").map((row) => row.last_name),
    ["Blake", "Patel"],
  );
  assert.deepEqual(
    filterBoardRows(rows, "placeholder", "").map((row) => row.last_name),
    ["Blake"],
  );
  assert.deepEqual(
    filterBoardRows(rows, "all", "pat").map((row) => row.last_name),
    ["Patel"],
  );
  assert.deepEqual(
    unenrolledMatches(rows, "jo").map((row) => row.first_name),
    ["Jordan"],
  );
  assert.deepEqual(unenrolledMatches(rows, "j"), []);
  assert.deepEqual(uniqueAccounts(rows).map((account) => account.account_name), [
    "Blake household",
    "Chen household",
    "Patel household",
  ]);
});

test("enrollmentBoardPath omits all-status and empty search", () => {
  assert.equal(enrollmentBoardPath(), "/api/admin/billing/enrollment-board");
  assert.equal(
    enrollmentBoardPath({ status: "all", q: "  " }),
    "/api/admin/billing/enrollment-board",
  );
  assert.equal(
    enrollmentBoardPath({ status: "unenrolled", q: "Avery" }),
    "/api/admin/billing/enrollment-board?status=unenrolled&q=Avery",
  );
});

test("fetchEnrollmentBoard returns the board on success", async () => {
  await withFetch(async (url, init) => {
    assert.equal(
      String(url),
      "http://localhost:3001/api/admin/billing/enrollment-board?status=placeholder&q=Jordan",
    );
    assert.equal(init.credentials, "include");
    assert.equal(init.headers["x-admin-key"], "test-key");
    return jsonResponse(200, {
      ok: true,
      counts: { total: 3, enrolled: 1, unenrolled: 2, placeholders: 1 },
      rows: [JORDAN],
    });
  }, async () => {
    const result = await fetchEnrollmentBoard(connection, {
      status: "placeholder",
      q: "Jordan",
    });
    assert.equal(result.kind, "ok");
    assert.equal(result.value.counts.placeholders, 1);
    assert.equal(result.value.rows[0].first_name, "Jordan");
    assert.equal(result.value.rows[0].is_placeholder, true);
  });
});

test("fetchEnrollmentBoard parses subscription billing_day and next_charge_date", async () => {
  await withFetch(async () => {
    return jsonResponse(200, {
      ok: true,
      counts: { total: 1, enrolled: 1, unenrolled: 0, placeholders: 0 },
      rows: [RILEY],
    });
  }, async () => {
    const result = await fetchEnrollmentBoard(connection);
    assert.equal(result.kind, "ok");
    assert.equal(result.value.rows[0].subscription.billing_day, 16);
    assert.equal(result.value.rows[0].subscription.next_charge_date, "2026-12-16");
  });
});

test("fetchEnrollmentBoard and plans treat 404 as API not available yet", async () => {
  await withFetch(
    async () => jsonResponse(404, { ok: false, error: "not_found" }),
    async () => {
      const board = await fetchEnrollmentBoard(connection);
      assert.equal(board.kind, "unavailable");
      const plans = await listEnrollmentPlans(connection);
      assert.equal(plans.kind, "unavailable");
      assert.equal(API_UNAVAILABLE_MESSAGE, "API not available yet");
    },
  );
});

test("enrollment API treats network failure as API not available yet", async () => {
  await withFetch(
    async () => {
      throw new TypeError("fetch failed");
    },
    async () => {
      const board = await fetchEnrollmentBoard(connection);
      assert.equal(board.kind, "unavailable");
    },
  );
});

test("createPlaceholder posts the contract body and reads a 201", async () => {
  const body = {
    first_name: "Jordan",
    last_name: "Blake",
    placeholder_reason: "Walk-in, paperwork later",
    account_name: "Blake household",
  };
  await withFetch(async (url, init) => {
    assert.equal(
      String(url),
      "http://localhost:3001/api/admin/participants/placeholders",
    );
    assert.equal(init.method, "POST");
    assert.deepEqual(JSON.parse(init.body), body);
    return jsonResponse(201, {
      ok: true,
      participant: {
        id: JORDAN.participant_id,
        first_name: "Jordan",
        last_name: "Blake",
        is_placeholder: true,
        placeholder_reason: "Walk-in, paperwork later",
        dob_is_placeholder: false,
      },
      account_id: "acct-blake",
      subscription: null,
    });
  }, async () => {
    const result = await createPlaceholder(connection, body);
    assert.equal(result.kind, "ok");
    assert.equal(result.value.participant.last_name, "Blake");
    assert.equal(result.value.account_id, "acct-blake");
    assert.equal(result.value.subscription, null);
  });
});

test("createEnrollmentSubscription returns 409 as a friendly conflict", async () => {
  await withFetch(async (url, init) => {
    assert.equal(
      String(url),
      "http://localhost:3001/api/admin/billing/subscriptions",
    );
    assert.equal(init.method, "POST");
    assert.deepEqual(JSON.parse(init.body), {
      participant_id: RILEY.participant_id,
      plan_id: BASIC_GROUP.id,
      create_initial_charge: false,
    });
    return jsonResponse(409, {
      ok: false,
      error: "overlapping_active_subscription",
    });
  }, async () => {
    const result = await createEnrollmentSubscription(connection, {
      participant_id: RILEY.participant_id,
      plan_id: BASIC_GROUP.id,
    });
    assert.equal(result.kind, "conflict");
    assert.equal(result.error, ALREADY_ENROLLED_MESSAGE);
  });
});

test("createEnrollmentSubscription success sends create_initial_charge false", async () => {
  await withFetch(async (_url, init) => {
    const sent = JSON.parse(init.body);
    assert.equal(sent.create_initial_charge, false);
    assert.equal("initial_payment" in sent, false);
    return jsonResponse(201, {
      ok: true,
      subscription: {
        id: "sub-avery",
        plan_id: BASIC_GROUP.id,
        plan_name: BASIC_GROUP.name,
        status: "active",
        start_date: "2026-12-01",
      },
    });
  }, async () => {
    const result = await createEnrollmentSubscription(connection, {
      participant_id: AVERY.participant_id,
      plan_id: BASIC_GROUP.id,
      start_date: "2026-12-01",
      create_initial_charge: false,
    });
    assert.equal(result.kind, "ok");
    assert.equal(result.value.plan_name, "Basic Group Plan");
    assert.equal(result.value.billing_day, null);
    assert.equal(result.value.next_charge_date, null);
  });
});

test("createEnrollmentSubscription prepaid omits create_initial_charge and reads receipt", async () => {
  await withFetch(async (_url, init) => {
    const sent = JSON.parse(init.body);
    assert.equal("create_initial_charge" in sent, false);
    assert.deepEqual(sent.initial_payment, {
      amount_cents: 10000,
      method: "cash",
      paid_at: "2026-12-12",
      reference: "Pay Link",
    });
    assert.equal(sent.billing_day, 16);
    return jsonResponse(200, {
      ok: true,
      subscription_id: "sub-avery",
      plan_definition_id: BASIC_GROUP.id,
      billing_day: 16,
      next_charge_date: "2026-12-16",
      payment_id: "pay-test",
      receipt_id: "rcpt-test",
    });
  }, async () => {
    const result = await createEnrollmentSubscription(connection, {
      participant_id: AVERY.participant_id,
      plan_id: BASIC_GROUP.id,
      billing_day: 16,
      initial_payment: {
        amount_cents: 10000,
        method: "cash",
        paid_at: "2026-12-12",
        reference: "Pay Link",
      },
    });
    assert.equal(result.kind, "ok");
    assert.equal(result.value.id, "sub-avery");
    assert.equal(result.value.billing_day, 16);
    assert.equal(result.value.next_charge_date, "2026-12-16");
    assert.equal(result.value.payment_id, "pay-test");
    assert.equal(result.value.receipt_id, "rcpt-test");
  });
});

test("createPlaceholder with a plan also sends create_initial_charge false", async () => {
  const body = {
    first_name: "Jordan",
    last_name: "Blake",
    placeholder_reason: "Walk-in, paperwork later",
    account_name: "Blake household",
    plan_id: BASIC_GROUP.id,
    start_date: "2026-12-01",
    create_initial_charge: false,
  };
  await withFetch(async (_url, init) => {
    assert.deepEqual(JSON.parse(init.body), body);
    return jsonResponse(201, {
      ok: true,
      participant: {
        id: JORDAN.participant_id,
        first_name: "Jordan",
        last_name: "Blake",
        is_placeholder: true,
        placeholder_reason: "Walk-in, paperwork later",
        dob_is_placeholder: false,
      },
      account_id: "acct-blake",
      subscription: {
        id: "sub-jordan",
        plan_id: BASIC_GROUP.id,
        plan_name: BASIC_GROUP.name,
        status: "active",
        start_date: "2026-12-01",
      },
    });
  }, async () => {
    const result = await createPlaceholder(connection, body);
    assert.equal(result.kind, "ok");
    assert.equal(result.value.subscription.plan_id, BASIC_GROUP.id);
  });
});

test("row plan assignment creates, swaps, or blocks when there is no account", () => {
  const today = "2026-12-01";
  assert.equal(rowHasAccount(QUINN), false);
  assert.equal(rowHasAccount(AVERY), true);
  assert.equal(selectedPlanId(AVERY), "");
  assert.equal(selectedPlanId(RILEY), BASIC_GROUP.id);
  assert.equal(NEEDS_ACCOUNT_NOTE, "Needs an account first");

  assert.deepEqual(
    planAssignmentForSelection(QUINN, BASIC_GROUP.id, today),
    { kind: "blocked", reason: "no_account" },
  );
  assert.equal(
    planAssignmentForSelection(RILEY, BASIC_GROUP.id, today).kind,
    "noop",
  );
  assert.deepEqual(planAssignmentForSelection(AVERY, BASIC_GROUP.id, today), {
    kind: "create",
    body: {
      participant_id: AVERY.participant_id,
      plan_id: BASIC_GROUP.id,
      account_id: AVERY.account_id,
      start_date: today,
      create_initial_charge: false,
    },
  });

  const swap = planAssignmentForSelection(
    RILEY,
    UNLIMITED.id,
    today,
    UNLIMITED.name,
  );
  assert.equal(swap.kind, "swap");
  assert.deepEqual(swap.body, {
    subscription_id: RILEY.subscription.id,
    plan_id: UNLIMITED.id,
    effective_date: today,
  });
  assert.equal(
    swap.confirm,
    planSwapConfirmMessage(RILEY, UNLIMITED.name),
  );
  assert.match(swap.confirm, /does not create a charge/i);
  assert.match(swap.confirm, /Riley Chen/);
  assert.match(swap.confirm, /Unlimited/);

  const options = rowPlanSelectOptions([BASIC_GROUP, UNLIMITED], RILEY);
  assert.deepEqual(
    options.map((option) => option.id),
    [BASIC_GROUP.id, UNLIMITED.id],
  );
  const stale = rowPlanSelectOptions([UNLIMITED], RILEY);
  assert.equal(stale[0].id, BASIC_GROUP.id);
  assert.equal(stale[0].label, "Basic Group Plan");
  assert.equal(enrollmentToday(new Date("2026-12-01T12:00:00Z")), "2026-12-01");
});

test("changeEnrollmentPlan posts subscription_id and plan_id", async () => {
  await withFetch(async (url, init) => {
    assert.equal(String(url), `http://localhost:3001${PLAN_CHANGE_PATH}`);
    assert.equal(init.method, "POST");
    assert.deepEqual(JSON.parse(init.body), {
      subscription_id: RILEY.subscription.id,
      plan_id: UNLIMITED.id,
      effective_date: "2026-12-01",
    });
    return jsonResponse(200, {
      ok: true,
      subscription: {
        id: RILEY.subscription.id,
        plan_id: UNLIMITED.id,
        plan_name: UNLIMITED.name,
        status: "active",
        start_date: "2026-01-01",
      },
    });
  }, async () => {
    const result = await changeEnrollmentPlan(connection, {
      subscription_id: RILEY.subscription.id,
      plan_id: UNLIMITED.id,
      effective_date: "2026-12-01",
    });
    assert.equal(result.kind, "ok");
    assert.equal(result.value.plan_name, "Unlimited");
  });
});

test("changeEnrollmentPlan treats 4xx as a row-level error", async () => {
  await withFetch(
    async () =>
      jsonResponse(400, { ok: false, error: "invalid_plan_id" }),
    async () => {
      const badPlan = await changeEnrollmentPlan(connection, {
        subscription_id: RILEY.subscription.id,
        plan_id: "not-a-plan",
        effective_date: "2026-12-01",
      });
      assert.equal(badPlan.kind, "error");
      assert.equal(badPlan.error, "invalid_plan_id");
    },
  );
  await withFetch(
    async () => jsonResponse(404, { ok: false, error: "not_found" }),
    async () => {
      const missing = await changeEnrollmentPlan(connection, {
        subscription_id: RILEY.subscription.id,
        plan_id: UNLIMITED.id,
      });
      assert.equal(missing.kind, "unavailable");
      assert.equal(API_UNAVAILABLE_MESSAGE, "API not available yet");
    },
  );
});
