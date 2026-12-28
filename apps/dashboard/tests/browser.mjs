// Synthetic HTTP contracts only. Never connects to production or writes records.
// Set DASHBOARD_PLAYWRIGHT_MODULE / DASHBOARD_BROWSER_EXECUTABLE for an existing runtime.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { createServer } from "vite";
import { localDate } from "../src/lib/operator.ts";
import { encodeRgbaPng } from "../src/lib/waiver-png.ts";

const playwrightModule = await import(
  process.env.DASHBOARD_PLAYWRIGHT_MODULE || "playwright"
);
const { chromium } = playwrightModule.chromium
  ? playwrightModule
  : playwrightModule.default;
const server = await createServer({
  server: { host: "127.0.0.1", port: 5174, strictPort: true },
});
await server.listen();
const browserOptions = {
  executablePath: process.env.DASHBOARD_BROWSER_EXECUTABLE || undefined,
  headless: true,
  args: process.env.DASHBOARD_BROWSER_EXECUTABLE
    ? [
        "--no-sandbox",
        "--single-process",
        "--in-process-gpu",
        "--use-gl=angle",
        "--use-angle=swiftshader",
        "--disable-dev-shm-usage",
        "--no-zygote",
      ]
    : [],
};
let browser = await chromium.launch(browserOptions);
const day = localDate();
const next = new Date(`${day}T12:00:00Z`);
next.setUTCDate(next.getUTCDate() + 1);
const nextDay = next.toISOString().slice(0, 10);
const person = {
  participant_id: "test-person",
  full_name: "[TU-TEST] Casey Ray",
  email: `${"long".repeat(16)}@tu-test.invalid`,
  cell_phone: "555-0100",
  account_count: 2,
  preferred_account_id: "payer-one",
  accounts: [
    {
      account_id: "payer-one",
      account_primary_contact_name: "[TU-TEST] Payer One",
      role: "guardian",
      account_status: "active",
    },
    {
      account_id: "payer-two",
      account_primary_contact_name: "[TU-TEST] Payer Two",
      role: "payer",
      account_status: "active",
    },
  ],
};
const classSession = {
  id: "test-session",
  starts_at: `${day}T23:00:00Z`,
  ends_at: `${nextDay}T00:00:00Z`,
  session_label: "[TU-TEST] Evening class",
  cancelled_at: null,
  class_id: "class-synthetic",
  notes: null,
  capacity: 16,
  booked_count: 1,
  occupied_count: 1,
  open_count: 15,
  waitlist_count: 0,
};
const waiver = {
  waiver_id: "test-waiver",
  participant_id: person.participant_id,
  participant_full_name: person.full_name,
  signed_at_utc: `${day}T12:00:00Z`,
};
const signaturePng = Buffer.from(
  await encodeRgbaPng(
    40,
    20,
    Uint8Array.from(
      { length: 40 * 20 * 4 },
      (_, index) => {
        const pixel = Math.floor(index / 4);
        const x = pixel % 40;
        const y = Math.floor(pixel / 40);
        const channel = index % 4;
        const ink = x > 4 && x < 30 && y > 4 && y < 16;
        if (channel === 3) return ink ? 255 : 0;
        return ink ? 12 : 0;
      },
    ),
  ),
);
const requests = [];
const errors = [];
const output = process.env.DASHBOARD_SCREENSHOT_DIR;
if (output) await mkdir(output, { recursive: true });

async function verify(width) {
  if (!browser.isConnected()) browser = await chromium.launch(browserOptions);
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  page.on("pageerror", (error) => errors.push(error.message));
  let failSummary = true,
    failDocument = true,
    documentReads = 0;
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (!["127.0.0.1", "localhost"].includes(url.hostname)) {
      await route.abort();
      return;
    }
    if (url.pathname === "/synthetic.pdf") {
      throw new Error("The stored waiver PDF must stay unopened.");
    }
    if (url.pathname === "/synthetic-signature.png") {
      await route.fulfill({
        status: 200,
        headers: {
          "content-type": "image/png",
          "access-control-allow-origin":
            route.request().headers()["origin"] || "http://127.0.0.1:5174",
          "access-control-allow-credentials": "true",
        },
        body: signaturePng,
      });
      return;
    }
    if (!url.pathname.startsWith("/api/admin/")) {
      await route.continue();
      return;
    }
    const headers = {
      "access-control-allow-origin":
        route.request().headers()["origin"] || "http://127.0.0.1:5174",
      "access-control-allow-credentials": "true",
      "access-control-allow-headers": "x-admin-key, content-type",
      "content-type": "application/json",
    };
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers });
      return;
    }
    const method = route.request().method();
    const path = url.pathname;
    if (method === "PATCH" && path.endsWith("/content")) {
      await route.fulfill({
        status: 200,
        headers,
        json: {
          ok: true,
          content: {
            id: "note-synthetic",
            session_id: classSession.id,
            notes: "Bring a towel",
            video_url: null,
            visibility: "staff",
            created_at: `${day}T12:00:00Z`,
            updated_at: `${day}T12:00:00Z`,
          },
        },
      });
      return;
    }
    if (method === "POST") {
      assert.ok(
        path.endsWith("/participants/placeholders") ||
          path.endsWith("/billing/subscriptions") ||
          path.endsWith("/billing/subscription-plan-change") ||
          path.endsWith("/billing/charges") ||
          path.endsWith("/billing/invoices") ||
          path.endsWith("/billing/ledger/payments") ||
          path.endsWith("/scheduling-v2/generate-sessions") ||
          path.endsWith("/bookings") ||
          path.endsWith("/cancel") ||
          path.endsWith("/check-in") ||
          path.endsWith("/no-show") ||
          path.endsWith("/credits/adjust") ||
          path.endsWith("/content"),
        "Dashboard writes are limited to enrollment, billing, and scheduling-v2 routes",
      );
      if (path.endsWith("/content")) {
        await route.fulfill({
          status: 200,
          headers,
          json: {
            ok: true,
            content: {
              id: "note-synthetic",
              session_id: classSession.id,
              notes: "Bring a towel",
              video_url: null,
              visibility: "staff",
              created_at: `${day}T12:00:00Z`,
              updated_at: `${day}T12:00:00Z`,
            },
          },
        });
        return;
      }
      if (path.endsWith("/scheduling-v2/generate-sessions")) {
        await route.fulfill({
          status: 200,
          headers,
          json: {
            ok: true,
            start: day,
            end: nextDay,
            created_count: 0,
            skipped_count: 8,
            created: [],
          },
        });
        return;
      }
      if (path.endsWith("/billing/ledger/payments")) {
        await route.fulfill({
          status: 200,
          headers,
          json: {
            ok: true,
            payment_id: "pay-synthetic",
            receipt_id: "rcpt-synthetic",
            account_id: "payer-one",
            participant_id: person.participant_id,
            amount_cents: 10000,
            allocations: [],
            balance_owed_cents: 0,
          },
        });
        return;
      }
      if (path.endsWith("/billing/charges")) {
        await route.fulfill({
          status: 200,
          headers,
          json: {
            ok: true,
            charge: {
              id: "chg-synthetic",
              account_id: "payer-one",
              participant_id: person.participant_id,
              amount_cents: 4500,
              due_at: day,
              status: "open",
              description: "Manual charge",
              outstanding_cents: 4500,
            },
          },
        });
        return;
      }
      if (path.endsWith("/billing/invoices")) {
        await route.fulfill({
          status: 200,
          headers,
          json: {
            ok: true,
            invoice_id: "inv-synthetic",
            invoice_number: "INV-0007",
            account_id: "payer-one",
            participant_id: person.participant_id,
            issued_at: day,
            due_at: day,
            status: "issued",
            total_cents: 4500,
            charge_ids: ["chg-synthetic"],
          },
        });
        return;
      }
      await route.fulfill({
        status: 201,
        headers,
        json: { ok: true, participant: null, subscription: null },
      });
      return;
    }
    assert.equal(method, "GET", "Dashboard must never perform a write");
    assert.equal(
      route.request().headers()["x-admin-key"],
      "local-synthetic-key",
    );
    requests.push(url);
    let data = { ok: true, rows: [] },
      status = 200;
    if (path.endsWith("/auth/me"))
      data = {
        ok: true,
        staff: {
          display_name: "[TU-TEST] Operator",
          role: "owner",
          auth_method: "staff_key",
        },
      };
    else if (path.endsWith("/participants/search")) {
      const q = url.searchParams.get("q");
      assert(q.length >= 2);
      assert.equal(url.searchParams.get("limit"), "25");
      if (q === "old") {
        await new Promise((resolve) => setTimeout(resolve, 700));
        data = { ok: true, rows: [{ ...person, full_name: "Stale result" }] };
      } else
        data = {
          ok: true,
          rows:
            q === "cap"
              ? Array.from({ length: 25 }, (_, i) => ({
                  ...person,
                  participant_id: `cap-${i}`,
                }))
              : [person],
        };
    } else if (path.endsWith("/summary/primary-kpis")) {
      if (failSummary) {
        status = 500;
        data = { ok: false, error: "summary_unavailable" };
      } else
        data = {
          ok: true,
          kpis: {
            expected_revenue_open_due_cents: 10000,
            total_visitors_present_checkins: 4,
            current_monthly_members_active_count: 2,
          },
        };
    } else if (path.endsWith("/waiver-compliance-gaps"))
      data = {
        ok: true,
        rows: [
          {
            participant_name: person.full_name,
            missing_waiver: true,
            latest_waiver_at: null,
          },
        ],
      };
    else if (path.endsWith("/session-content"))
      data = { ok: true, rows: [] };
    else if (path.endsWith("/content")) {
      status = 404;
      data = { ok: false, error: "content_not_found" };
    } else if (path.endsWith("/bookings"))
      data = {
        ok: true,
        session_id: classSession.id,
        capacity: 16,
        occupied_count: 1,
        booked_count: 1,
        waitlist_count: 0,
        rows: [
          {
            id: "bk-synthetic",
            session_id: classSession.id,
            participant_id: person.participant_id,
            status: "booked",
            credit_state: "held",
            created_at: `${day}T12:00:00Z`,
            updated_at: `${day}T12:00:00Z`,
            cancelled_at: null,
            checked_in_at: null,
            no_show_at: null,
            promoted_at: null,
            created_by: "staff:test",
            booked_by: null,
            cancelled_by: null,
            checked_in_by: null,
            no_show_by: null,
            participant: {
              id: person.participant_id,
              full_name: person.full_name,
              email: "casey.ray@tu-test.invalid",
              is_placeholder: false,
            },
          },
        ],
      };
    else if (path.includes("/reports/attendance"))
      data = {
        ok: true,
        from: day,
        to: day,
        rowCount: 1,
        rows: [
          {
            session_id: classSession.id,
            starts_at: classSession.starts_at,
            ends_at: classSession.ends_at,
            session_label: classSession.session_label,
            class_id: classSession.class_id,
            cancelled_at: null,
            booked: 1,
            checked_in: 0,
            no_shows: 0,
            late_cancels: 0,
          },
        ],
      };
    else if (path.includes("/reports/participants"))
      data = {
        ok: true,
        from: day,
        to: day,
        rowCount: 1,
        rows: [
          {
            participant_id: person.participant_id,
            full_name: person.full_name,
            email: "casey.ray@tu-test.invalid",
            classes_attended: 0,
            credits_used: 0,
          },
        ],
      };
    else if (path.includes("/credits"))
      data = {
        ok: true,
        credits: {
          participant_id: person.participant_id,
          week_start: day,
          kind: "weekday",
          mode: "unlimited",
          weekly_limit: null,
          adjustments: 0,
          held: 0,
          consumed: 0,
          spent: 0,
          remaining: null,
          entitlement_id: "ent-synthetic",
          applies_to: "weekday",
          access_override: false,
        },
      };
    else if (/\/scheduling-v2\/sessions\/[^/]+$/.test(path))
      data = {
        ok: true,
        session: classSession,
      };
    else if (path.endsWith("/scheduling-v2/sessions"))
      data = {
        ok: true,
        start: day,
        end: nextDay,
        rows: [
          classSession,
          {
            ...classSession,
            id: "late-session",
            session_label: "Late local class",
            starts_at: `${nextDay}T02:00:00Z`,
            ends_at: `${nextDay}T03:00:00Z`,
          },
          {
            ...classSession,
            id: "outside-day",
            session_label: "Outside local day",
            starts_at: `${day}T02:00:00Z`,
          },
        ],
      };
    else if (path.endsWith("/waivers"))
      data = {
        ok: true,
        rows:
          url.searchParams.get("offset") === "0"
            ? [
                waiver,
                ...Array.from({ length: 49 }, (_, i) => ({
                  ...waiver,
                  waiver_id: `waiver-${i}`,
                  participant_id: "someone-else",
                  participant_full_name: `Other signer ${i}`,
                })),
              ]
            : [],
      };
    else if (path.endsWith("/waivers/test-waiver")) {
      documentReads++;
      if (failDocument) {
        status = 500;
        data = { ok: false, error: "signed_url_failed" };
      } else
        data = {
          ok: true,
          documentPdfUrl: `http://127.0.0.1:5174/synthetic.pdf?revision=${documentReads}`,
          signatureUrl: `http://127.0.0.1:5174/synthetic-signature.png?revision=${documentReads}`,
          documentSha256: "ab".repeat(32),
          content_version: "test-v1",
          locale: "en",
        };
    }     else if (path.endsWith("/waiver-documents")) {
      assert.equal(url.searchParams.get("start"), day);
      assert.equal(url.searchParams.get("end"), nextDay);
      data = {
        ok: true,
        rows: [
          {
            ...waiver,
            participant_date_of_birth: "1991-04-02",
            participant_email: person.email,
            heart_disease: false,
            high_blood_pressure: true,
            consent_acknowledged: true,
            initials_risk_assumption: "CR",
            locale: "en",
            content_version: "test-v1",
          },
        ],
      };
    } else if (path.endsWith("/enrollment-board"))
      data = {
        ok: true,
        counts: { total: 4, enrolled: 1, unenrolled: 3, placeholders: 1 },
        rows: [
          {
            participant_id: "enroll-jordan",
            first_name: "Jordan",
            last_name: "Blake",
            is_placeholder: true,
            placeholder_reason: "Walk-in, paperwork later",
            dob_is_placeholder: true,
            waiver_signed: false,
            account_id: "acct-blake",
            account_name: "Blake household",
            subscription: null,
          },
          {
            participant_id: "enroll-riley",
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
              start_date: `${day}`,
            },
          },
          {
            participant_id: "enroll-avery",
            first_name: "Avery",
            last_name: "Patel",
            is_placeholder: false,
            placeholder_reason: null,
            dob_is_placeholder: false,
            waiver_signed: false,
            account_id: "acct-patel",
            account_name: "Patel household",
            subscription: null,
          },
          {
            participant_id: "enroll-quinn",
            first_name: "Quinn",
            last_name: "Morrow",
            is_placeholder: false,
            placeholder_reason: null,
            dob_is_placeholder: false,
            waiver_signed: true,
            account_id: null,
            account_name: null,
            subscription: null,
          },
        ],
      };
    else if (path.endsWith("/billing/plans"))
      data = {
        ok: true,
        plans: [
          {
            id: "plan-group",
            name: "Basic Group Plan",
            plan_category: "group",
            billing_cadence: "monthly",
            price_cents: 10000,
            is_active: true,
          },
          {
            id: "plan-unlimited",
            name: "Unlimited",
            plan_category: "hybrid",
            billing_cadence: "monthly",
            price_cents: 17500,
            is_active: true,
          },
        ],
      };
    else if (path.endsWith("/billing/people"))
      data = {
        ok: true,
        rows: [
          {
            person_id: person.participant_id,
            participant_id: person.participant_id,
            full_name: person.full_name,
            email: "casey.ray@tu-test.invalid",
            cell_phone: "555-0100",
            balance_owed_cents: 10000,
            account_id: "payer-one",
          },
        ],
      };
    else if (path.includes("/billing/people/") && path.endsWith("/ledger"))
      data = {
        ok: true,
        person: {
          person_id: person.participant_id,
          participant_id: person.participant_id,
          full_name: person.full_name,
          email: "casey.ray@tu-test.invalid",
          cell_phone: "555-0100",
        },
        account: {
          account_id: "payer-one",
          role: "guardian",
          status: "active",
          primary_contact_name: "[TU-TEST] Payer One",
        },
        balance_owed_cents: 10000,
        open_charges: [
          {
            id: "chg-synthetic",
            amount_cents: 10000,
            outstanding_cents: 10000,
            due_at: day,
            status: "open",
            description: "Studio dues",
          },
        ],
        invoices: [
          {
            id: "inv-synthetic",
            invoice_number: "INV-0007",
            issued_at: day,
            due_at: day,
            status: "issued",
            total_cents: 10000,
            notes: "Studio dues",
            charge_ids: ["chg-synthetic"],
          },
        ],
        payments: [],
        receipts: [],
        entries: [],
      };
    else if (path.includes("/billing/subscriptions/current"))
      data = {
        ok: true,
        id: "sub-synthetic",
        plan: {
          id: "plan-group",
          name: "Basic Group Plan",
          price_cents: 10000,
          is_active: true,
        },
        billing_day: 16,
        next_charge_date: "2026-12-16",
      };
    else if (path.endsWith("/ar-aging"))
      data = {
        ok: true,
        rows: [
          {
            scope: "account",
            account_id: "payer-one",
            total_outstanding_cents: 10000,
            open_item_count: 1,
            bucket_0_30_cents: 10000,
          },
          {
            scope: "total",
            total_outstanding_cents: 10000,
            open_item_count: 1,
            bucket_0_30_cents: 10000,
          },
        ],
      };
    else if (path.endsWith("/attendance-utilization-weekly"))
      data = {
        ok: true,
        rows: [{ week_start: day, present_count: 4, session_count: 1 }],
      };
    try {
      await route.fulfill({ status, headers, json: data });
    } catch {
      /* superseded searches can be cancelled before the fixture responds */
    }
  });
  await page.goto("http://127.0.0.1:5174");
  await page
    .getByLabel("Staff key", { exact: true })
    .fill("local-synthetic-key");
  await page.getByRole("button", { name: "Unlock workspace" }).click();
  await page
    .getByRole("heading", { name: "At the desk", exact: true })
    .waitFor();
  const summary = page
    .locator(".operator-panel")
    .filter({
      has: page.getByRole("heading", { name: "This month’s context" }),
    });
  await summary.getByText("Unavailable: summary_unavailable.").waitFor();
  assert.equal(
    await summary.locator(".metric strong").first().innerText(),
    "Unavailable",
  );
  failSummary = false;
  await page
    .getByRole("button", { name: "Refresh summary", exact: true })
    .click();
  await summary.getByText("$100.00", { exact: true }).waitFor();
  assert.equal(
    await page.getByText("Outside local day", { exact: true }).count(),
    0,
  );
  await page.getByText("Late local class", { exact: true }).waitFor();
  if (output) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: `${output}/today-${width}.png`,
      fullPage: true,
    });
  }

  const search = page.getByLabel("Find a participant", { exact: false });
  assert.equal(
    await search.isVisible(),
    false,
    "Find a participant stays off Today",
  );
  const nav =
    width >= 1024
      ? page.getByRole("navigation", { name: "Main navigation" })
      : page.getByRole("navigation", { name: "Mobile navigation" });
  await nav.getByRole("link", { name: "People", exact: true }).click();
  await page.getByRole("heading", { name: "People", exact: true }).waitFor();
  const input = page.getByLabel("Find a participant", { exact: false });
  await input.waitFor();
  await input.fill("c");
  await page.waitForTimeout(300);
  assert(!requests.some((url) => url.searchParams.get("q") === "c"));
  await input.fill("old");
  await page.waitForTimeout(320);
  await input.fill("Casey");
  await page.locator(".person-result").first().waitFor();
  await page.waitForTimeout(750);
  assert.equal(
    await page.getByText("Stale result", { exact: true }).count(),
    0,
  );
  await input.fill("cap");
  await page
    .getByText("Showing the first 25 matches.", { exact: false })
    .waitFor();
  await input.fill("Casey");
  await page.waitForFunction(
    () => document.querySelectorAll(".person-result").length === 1,
  );
  await input.press("ArrowDown");
  await input.press("Enter");
  await page.getByRole("heading", { name: "People", exact: true }).waitFor();
  const personPanel = page.locator(".participant-lookup");
  assert.equal(
    await personPanel
      .getByRole("button", { name: "Review this payer" })
      .count(),
    2,
  );
  await personPanel
    .getByRole("button", { name: "Review this payer" })
    .first()
    .click();
  await page.getByRole("heading", { name: "Billing", exact: true }).waitFor();
  assert.equal(
    await search.isVisible(),
    false,
    "Find a participant stays off Billing",
  );
  if (width >= 1024) {
    await page
      .getByRole("button", { name: "[TU-TEST] Casey Ray No plan" })
      .waitFor();
    await page.getByText("$100.00 OWED", { exact: true }).waitFor();
  } else {
    await page.getByRole("button", { name: "Record →" }).waitFor();
    await page.getByRole("button", { name: "Owed" }).waitFor();
  }
  await nav.getByRole("link", { name: "People", exact: true }).click();
  await input.waitFor();
  assert.equal(await input.inputValue(), "Casey");
  await page.getByLabel("Only [TU-TEST] Casey Ray on this loaded page").check();
  await page
    .getByRole("button", { name: "View document", exact: true })
    .click();
  await page.getByText("Unavailable: signed_url_failed.").waitFor();
  failDocument = false;
  await page.getByRole("button", { name: "Refresh document link" }).click();
  const readsBeforeOpen = documentReads;
  await page.getByRole("button", { name: "Open signed PDF" }).click();
  const preview = page.getByTitle("Signed waiver PDF");
  await preview.waitFor();
  await preview.scrollIntoViewIfNeeded();
  if (output) {
    await page.screenshot({
      path: `${output}/signed-pdf-${width}.png`,
    });
  }
  await page.getByRole("link", { name: "Download signed PDF" }).waitFor();
  const previewSrc = await preview.getAttribute("src");
  assert.match(previewSrc, /^blob:/);
  const previewBytes = await page.evaluate(async (url) => {
    const response = await fetch(url);
    return (await response.arrayBuffer()).byteLength;
  }, previewSrc);
  assert.ok(previewBytes > 1000, "opened PDF is empty");
  assert.equal(
    await page.evaluate(async (url) => {
      const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
      return String.fromCharCode(...bytes.slice(0, 5));
    }, previewSrc),
    "%PDF-",
  );
  assert.ok(documentReads >= readsBeforeOpen);
  await page.getByRole("button", { name: "Refresh document link" }).click();
  await preview.waitFor();
  await page.getByRole("button", { name: "Next page", exact: true }).click();
  await page
    .getByText("No waiver for this participant on the loaded page.", {
      exact: false,
    })
    .waitFor();

  await nav.getByRole("link", { name: "Today", exact: true }).click();
  await page
    .getByRole("button", { name: "Open session", exact: true })
    .first()
    .click();
  await page
    .getByRole("heading", { name: "[TU-TEST] Evening class", level: 2 })
    .waitFor();
  await page.getByText("1 booked / 16 · 0 waitlist", { exact: false }).waitFor();
  await page.getByRole("button", { name: "Check in", exact: true }).waitFor();
  await page.getByRole("button", { name: "Generate 4 weeks", exact: true }).click();
  await page
    .getByText("No new sessions. 8 already existed.", { exact: false })
    .waitFor();
  assert.equal(
    await page.getByText("unhydrated-person", { exact: true }).count(),
    0,
  );

  await page
    .locator(width >= 1024 ? ".operator-rail" : ".workspace-header")
    .getByRole("link", { name: "More", exact: true })
    .click();
  assert.equal(
    await page.getByRole("link", { name: "Receipts tool" }).getAttribute("href"),
    "http://localhost:5176",
  );
  assert.equal(
    await page
      .getByRole("link", { name: "Waiver review tool" })
      .getAttribute("href"),
    "http://localhost:5177",
  );
  if (output)
    await page.screenshot({
      path: `${output}/tools-${width}.png`,
      fullPage: true,
    });
  await page.getByRole("button", { name: "Date filters" }).click();
  await page.getByLabel("Start date", { exact: true }).fill("2026-01-01");
  await page.getByLabel("End date", { exact: true }).fill("2026-12-31");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await page
    .getByText("Applied dates: 2026-01-01 through 2026-12-31", { exact: false })
    .waitFor();

  await nav.getByRole("link", { name: "Billing", exact: true }).click();
  await page.getByRole("heading", { name: "Billing", exact: true }).waitFor();
  if (width >= 1024) {
    assert.equal(
      await page.getByRole("link", { name: "Receipts tool" }).getAttribute("href"),
      "http://localhost:5176",
    );
  }

  for (const name of [
    "Today",
    "People",
    "Enrollment",
    "Billing",
    "Classes",
    "More",
  ]) {
    await page
      .locator(
        name === "More" && width < 1024
          ? ".workspace-header"
          : width >= 1024
            ? ".operator-rail"
            : ".bottom-nav",
      )
      .getByRole("link", { name, exact: true })
      .click();
    await page
      .getByRole("heading", {
        name: name === "Today" ? "At the desk" : name,
        exact: true,
        level: 1,
      })
      .waitFor();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    assert.equal(overflow, false, `${name} overflows at ${width}px`);
    assert.equal(
      await search.isVisible(),
      name === "People",
      `Find a participant visibility on ${name}`,
    );
    if (output && width === 1440) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({
        path: `${output}/${name.toLowerCase()}-1440.png`,
        fullPage: false,
      });
    }
  }
  await page.goBack();
  await page
    .getByRole("heading", { name: "Classes", exact: true, level: 1 })
    .waitFor();
  assert.equal(
    await search.isVisible(),
    false,
    "Find a participant stays off Classes",
  );
  await nav.getByRole("link", { name: "People", exact: true }).click();
  await input.waitFor();
  assert.equal(
    await input.inputValue(),
    "Casey",
    "Search state survives leaving People",
  );
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  if (
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth + 1,
    )
  )
    console.log(
      await page.evaluate(() =>
        [...document.querySelectorAll("body *")]
          .filter(
            (el) =>
              el.getClientRects().length &&
              el.getBoundingClientRect().right > innerWidth + 1,
          )
          .map((el) => ({
            tag: el.tagName,
            class: el.className,
            right: el.getBoundingClientRect().right,
            text: el.textContent.slice(0, 80),
          }))
          .slice(0, 15),
      ),
    );
  if (output)
    await page.screenshot({
      path: `${output}/zoom-${width}.png`,
      fullPage: true,
    });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth + 1,
    ),
    false,
    "200% text zoom must reflow",
  );
  assert.equal(
    await page.evaluate(() => localStorage.length + sessionStorage.length),
    0,
  );
  await page.getByRole("button", { name: /^(Lock|Sign out)$/ }).click();
  await page.getByRole("button", { name: "Unlock workspace" }).waitFor();
  assert.equal(
    await page.getByLabel("Staff key", { exact: true }).inputValue(),
    "",
  );
  assert.equal(await page.locator(".person-result").count(), 0);
  await browser.close();
  console.log(
    `PASS ${width}px: lookup, stale search, explicit payer, waivers/retry, local-day agenda, attendance, filters, Back, lock, and reflow at 200% text zoom`,
  );
}
try {
  for (const width of [1440, 390, 320]) await verify(width);
  assert.deepEqual(errors, []);
  console.log(
    `PASS ${requests.length} synthetic GET requests; no production traffic or writes; no runtime page errors`,
  );
} finally {
  await browser.close();
  await server.close();
}
