import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import {
  amountFontSize,
  amountGlyphs,
  applyAmountKey,
  applyAmountSubmit,
  eventToAmountKey,
  parseAmountCents,
} from "../src/components/billing/amount-input.ts";
import {
  BILLING_ACCOUNT_PLACEHOLDER_REASON,
  createPayerAccount,
  payerAccountRequest,
  withCreatedAccount,
} from "../src/components/billing/create-payer-account.ts";
import {
  emptyPayerMessage,
  formatOwedList,
  hasBillingAccount,
  highlightName,
  householdAccountName,
  matchesPayerQuery,
  payerDisplayName,
  payerInitials,
  rankPayers,
} from "../src/components/billing/payer-search.ts";
import {
  SAMPLE_PAYERS,
  SAMPLE_RECENT_PAYER_IDS,
} from "../src/components/billing/sample-payers.ts";

const connection = { apiBase: "http://localhost:3001", adminKey: "test-key" };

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

test("amount keypad accepts digits, a leading decimal, and at most two fraction digits", () => {
  assert.deepEqual(applyAmountKey("", "5"), { ok: true, raw: "5" });
  assert.deepEqual(applyAmountKey("", "."), { ok: true, raw: "0." });
  assert.deepEqual(applyAmountKey("0", "7"), { ok: true, raw: "7" });
  assert.deepEqual(applyAmountKey("0", "0"), { ok: true, raw: "0" });
  assert.deepEqual(applyAmountKey("12", "."), { ok: true, raw: "12." });
  assert.deepEqual(applyAmountKey("12.", "5"), { ok: true, raw: "12.5" });
  assert.deepEqual(applyAmountKey("12.5", "0"), { ok: true, raw: "12.50" });
  assert.equal(applyAmountKey("12.50", "1").ok, false);
  assert.equal(applyAmountKey("12.50", "1").reason, "extra_fraction");
  assert.equal(applyAmountKey("12.50", ".").reason, "second_dot");
});

test("amount keypad caps integer digits at five and shakes empty backspace", () => {
  assert.deepEqual(applyAmountKey("12345", "6"), {
    ok: false,
    reason: "too_many_integer",
    raw: "12345",
  });
  assert.deepEqual(applyAmountKey("12345", "backspace"), {
    ok: true,
    raw: "1234",
  });
  assert.deepEqual(applyAmountKey("", "backspace"), {
    ok: false,
    reason: "empty_backspace",
    raw: "",
  });
  assert.deepEqual(applyAmountKey("12.5", "clear"), { ok: true, raw: "" });
});

test("owed and record reject a zero amount", () => {
  assert.equal(applyAmountSubmit("").reason, "zero_submit");
  assert.equal(applyAmountSubmit("0").reason, "zero_submit");
  assert.equal(applyAmountSubmit("0.00").reason, "zero_submit");
  assert.deepEqual(applyAmountSubmit("125.50"), { ok: true, raw: "125.50" });
});

test("amount cents, commas, glyph keys, and display size follow the spec", () => {
  assert.equal(parseAmountCents(""), 0);
  assert.equal(parseAmountCents("125.50"), 12550);
  assert.equal(parseAmountCents("125."), 12500);
  assert.equal(parseAmountCents("1.5"), 150);
  const glyphs = amountGlyphs("1250.50");
  assert.deepEqual(
    glyphs.map((glyph) => `${glyph.key}:${glyph.char}`),
    ["d3:1", "c3:,", "d2:2", "d1:5", "d0:0", "dot:.", "f0:5", "f1:0"],
  );
  assert.equal(amountFontSize("125.50"), 112);
  assert.equal(amountFontSize("1250"), 92);
  assert.equal(amountFontSize("12500"), 78);
  assert.equal(amountFontSize("125.50", "who"), 48);
  assert.equal(eventToAmountKey({ key: "Backspace" }), "backspace");
  assert.equal(eventToAmountKey({ key: "," }), ".");
});

test("payer search matches name substrings or exact initials and ranks recent first", () => {
  const alex = SAMPLE_PAYERS.find((row) => row.firstName === "Alex");
  const priya = SAMPLE_PAYERS.find((row) => row.firstName === "Priya");
  const elena = SAMPLE_PAYERS.find((row) => row.firstName === "Elena");
  assert.equal(payerDisplayName(alex), "Alex Rivera");
  assert.equal(payerInitials(alex), "AR");
  assert.equal(matchesPayerQuery(alex, "ri"), true);
  assert.equal(matchesPayerQuery(priya, "ri"), true);
  assert.equal(matchesPayerQuery(elena, "ri"), false);
  assert.equal(matchesPayerQuery(alex, "ar"), true);
  assert.equal(matchesPayerQuery(priya, "pn"), true);
  assert.equal(matchesPayerQuery(alex, "pn"), false);

  const ranked = rankPayers(SAMPLE_PAYERS, "", SAMPLE_RECENT_PAYER_IDS);
  assert.deepEqual(
    ranked.slice(0, 2).map((row) => row.firstName),
    ["Elena", "Alex"],
  );

  const filtered = rankPayers(SAMPLE_PAYERS, "ri", SAMPLE_RECENT_PAYER_IDS);
  assert.deepEqual(
    filtered.map((row) => row.firstName),
    ["Alex", "Priya"],
  );
});

test("name highlight, owed formatting, and empty copy match the who-paid step", () => {
  assert.deepEqual(highlightName("Alex Rivera", "ri"), [
    { text: "Alex ", match: false },
    { text: "Ri", match: true },
    { text: "vera", match: false },
  ]);
  assert.deepEqual(highlightName("Priya Natarajan", "ri"), [
    { text: "P", match: false },
    { text: "ri", match: true },
    { text: "ya Natarajan", match: false },
  ]);
  assert.equal(formatOwedList(0), null);
  assert.equal(formatOwedList(8500), "85.00");
  assert.equal(emptyPayerMessage("el"), "No one matches “el”.");
});

test("people without a billing account expose create-account and a household name", () => {
  const jordan = SAMPLE_PAYERS.find((row) => row.firstName === "Jordan");
  assert.equal(hasBillingAccount(jordan), false);
  assert.equal(householdAccountName(jordan), "Blake household");
  const request = payerAccountRequest(jordan);
  assert.deepEqual(request, {
    first_name: "Jordan",
    last_name: "Blake",
    placeholder_reason: BILLING_ACCOUNT_PLACEHOLDER_REASON,
    account_name: "Blake household",
  });
});

test("createPayerAccount reuses Enrollment placeholder POST with account_name", async () => {
  const jordan = SAMPLE_PAYERS.find((row) => row.firstName === "Jordan");
  await withFetch(async (url, init) => {
    assert.equal(
      String(url),
      "http://localhost:3001/api/admin/participants/placeholders",
    );
    assert.equal(init.method, "POST");
    assert.equal(init.credentials, "include");
    assert.deepEqual(JSON.parse(init.body), {
      first_name: "Jordan",
      last_name: "Blake",
      placeholder_reason: BILLING_ACCOUNT_PLACEHOLDER_REASON,
      account_name: "Blake household",
    });
    return jsonResponse(201, {
      ok: true,
      participant: {
        id: jordan.id,
        first_name: "Jordan",
        last_name: "Blake",
        is_placeholder: true,
        placeholder_reason: BILLING_ACCOUNT_PLACEHOLDER_REASON,
        dob_is_placeholder: false,
      },
      account_id: "acct-blake-new",
      subscription: null,
    });
  }, async () => {
    const result = await createPayerAccount(connection, jordan);
    assert.equal(result.kind, "ok");
    assert.deepEqual(result.value, {
      accountId: "acct-blake-new",
      accountName: "Blake household",
    });
    assert.equal(
      withCreatedAccount(jordan, result.value).accountId,
      "acct-blake-new",
    );
  });
});

test("sample payers are invented names only", () => {
  for (const person of SAMPLE_PAYERS) {
    assert.match(person.id, /^payer-/);
    assert.equal(typeof person.firstName, "string");
    assert.ok(person.firstName.length > 1);
  }
});

test("preview route is registered and billing components live under src/components/billing", () => {
  const dir = dirname(fileURLToPath(import.meta.url));
  const main = readFileSync(join(dir, "../src/main.tsx"), "utf8");
  assert.match(main, /path="\/preview\/billing"/);
  assert.match(main, /BillingPreviewPage/);
  const preview = readFileSync(join(dir, "../src/pages/BillingPreview.tsx"), "utf8");
  assert.match(preview, /AmountKeypad/);
  assert.match(preview, /PayerPicker/);
  assert.match(preview, /SAMPLE_PAYERS/);
  assert.doesNotMatch(preview, /billing-docs/);
});
