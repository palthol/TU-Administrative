# Admin API reference (as consumed by the front-ends)

This is the contract the admin front-ends call. It documents the **real, deployed** API in
the `temple underground signup` repo (`services/api`). The canonical, fuller server-side
reference lives there at `docs/admin-api.md`; this file is the front-end-facing subset plus
the exact shapes the UIs depend on.

- **Base URL:** `http://localhost:3001` locally; the deployed host in production.
- **Credentials:** all calls use `fetch(..., { credentials:'include' })`. Apps never read cookies;
  auth state comes only from `GET /api/auth/me`.
- **SSO auth:** `POST /api/auth/login` with `{ email, password }` returns `200 { email }` and the API
  sets a host-only HttpOnly cookie named `__Host-tu_admin_session` on `api.templeunderground.com`
  (`SameSite=Strict`, no `Domain`), or `401`. `503` when the auth provider is down. `429 { error:"rate_limited" }`
  when rate limited. `GET /api/auth/me` returns `200 { email }` or `401`. `POST /api/auth/logout`
  returns `204`.
- **Admin auth:** when SSO is deployed, `/api/admin/*` is authorized by that cookie session (browser
  attaches it because calls use `credentials:'include'`). If SSO is not deployed yet
  (`GET /api/auth/me` returns `404`), `/api/admin/*` is guarded by header
  `x-admin-key: <ADMIN_API_KEY>`.
- **Viewer auth:** `GET /api/viewer/*` on the API is still Cloudflare Access. The waiver
  viewer app does not call it. That app sends `x-admin-key` to `/api/admin/auth/me` and
  `GET /api/admin/reporting/views/waiver-documents`.
- **Envelope:** `200 { ok:true, ... }` on success; non-2xx `{ ok:false, error }` on failure.
- **Money:** integer cents.

> Status codes are `200` for success (including creates), **not** `201`. Clients key off
> `res.ok`.

---

## Billing — personal finance entries  ⚠️ requires migration `0017`

### `POST /api/admin/billing/personal-finance-entries`
Operator cash log / lightweight invoice. No account/charge UUIDs required.

Cash:
```json
{ "entry_kind":"cash_received", "member_display_name":"Alex", "amount_cents":15000,
  "method":"cash", "issued_by":"Jordan", "notes":"optional", "account_id":"uuid?" }
```
Invoice:
```json
{ "entry_kind":"invoice", "member_display_name":"Alex", "amount_cents":8900,
  "issued_by":"Jordan", "due_at":"2026-04-30", "invoice_status":"draft",
  "notes":"optional", "account_id":"uuid?" }
```
Success: `{ "ok":true, "id":"<uuid>" }`
Rules: `entry_kind ∈ {cash_received, invoice}`; `member_display_name`, `issued_by` required;
`amount_cents > 0`; cash requires a valid `method`; invoice defaults `due_at` to tomorrow
(UTC) and `invoice_status` to `draft` (`draft|sent|paid|void`).
Errors: `invalid_entry_kind`, `member_display_name_required`, `invalid_amount_cents`,
`issued_by_required`, `invalid_payment_method`, `invalid_invoice_status`.

### `GET /api/admin/billing/personal-finance-entries?limit=80&entry_kind=`
Success: `{ "ok":true, "rows": PersonalEntry[] }` (newest first; `limit` default 100, max 500;
optional `entry_kind` filter).
```ts
PersonalEntry = { id; entry_kind; member_display_name; amount_cents; method?; issued_by;
  notes?; due_at?; invoice_status?; account_id?; charge_id?; created_at? }
```

### `POST /api/admin/billing/personal-finance-entries/:id/invoice-status`
Body `{ "status":"sent"|"paid"|"void"|"draft" }` → `{ "ok":true, "id", "invoice_status" }`.
Only `entry_kind='invoice'` rows. Errors: `entry_not_found` (404),
`only_invoice_entries_support_status`, `invalid_status`.

---

## Billing — external counterparty

### `POST /api/admin/billing/external-counterparty-accounts`
Body `{ "display_name", "phone?", "email?", "notes?", "created_by?" }`
→ `{ "ok":true, "account_id":"<uuid>", "account": {...} }`.
Inserts an `accounts` row (no participant link); `display_name` → `primary_contact_name`.
Error: `display_name_required`.

---

## Billing ledger (Cash App-style)  ⚠️ TU-api #75/#76, schema not applied to production

Dashboard Billing (`#billing`) codes against these routes. Same admin cookie /
`x-admin-key`. Money is integer cents. `person_id` and `participant_id` are aliases.
If `GET /billing/people` is `404`/`501`/`503` (`ledger_schema_unavailable`), the
screen shows **API not available yet**.

### `GET /api/admin/billing/people?limit=100&offset=0`
Searchable list with each person's open balance. Dashboard fetches pages of 100
and filters names client-side (the API `q` requires 2+ characters).
Success: `{ ok:true, rows:[{ person_id, participant_id, full_name, email, cell_phone, balance_owed_cents, account_id }] }`.
Does **not** include plan, member-since, or last payment.

### `GET /api/admin/billing/people/:personId/ledger`
Per-person ledger. Success: `{ ok:true, person, account, balance_owed_cents, open_charges, invoices, payments, receipts, entries }`.
Dashboard also calls `GET /api/admin/billing/subscriptions/current?participant_id=`
to fill plan name/price when that route is available.

### `POST /api/admin/billing/charges`
Owed path. Body `{ person_id, account_id?, amount_cents, description, due_at }` (`due_at` is `YYYY-MM-DD`;
dashboard defaults to today+14 and sends `description` `"Manual charge"` or the plan name).
Success: `{ ok:true, charge:{ id, amount_cents, due_at, status:"open", outstanding_cents, … } }`.

### `POST /api/admin/billing/charges/:chargeId/void`
Not wired in this Billing screen. Body `{ reason }`.

### `POST /api/admin/billing/ledger/payments`
Record path. Body `{ person_id, account_id?, amount_cents, method:"cash"|"card"|"other", issued_by, notes?, idempotency_key? }`.
Always creates a `money_in` receipt. Blocked `409 nothing_owed` / `overpayment_not_allowed`
(both include `balance_owed_cents`). Dashboard maps Venmo / Zelle / Cash App to `method:"other"`
plus a notes prefix because those are not first-class ledger methods.
Success: `{ ok:true, payment_id, receipt_id, amount_cents, allocations, balance_owed_cents }`.
There is no `GET /billing/receipts/:id`; the UI reloads the person ledger after a payment.

### `POST /api/admin/billing/invoices`
Creates a numbered invoice from open uninvoiced charges. Dashboard sends the charge just
created on the Owed path. Body `{ person_id, account_id?, due_at?, charge_ids?, created_by? }`.
Success: `{ ok:true, invoice_id, invoice_number:"INV-0001", issued_at, due_at, status:"issued", total_cents, charge_ids }`.

### `GET /api/admin/billing/invoices/:invoiceId`
Print payload: `{ ok:true, invoice, person, account, lines[] }`.

### `POST /api/admin/billing/generate-subscription-charges`
TU-api #76. Owner/finance only. **Not wired** on the Billing screen (no automatic pay-now /
generate-now control). Body/query `{ dry_run?: boolean }`.

---

## Billing — formal payment

### `POST /api/admin/billing/record-payment`
```json
{ "account_id":"uuid", "amount_cents":8900, "method":"cash", "issued_by":"Jordan",
  "allocations":[{ "charge_id":"uuid", "amount_cents":8900 }],
  "paid_at":"ISO?", "reference":"optional", "notes":"optional", "issue_receipt":true }
```
Success: `{ "ok":true, "payment_id":"<uuid>", "receipt_id":"<uuid>|null" }`.
Server validates: allocations sum to `amount_cents`; each charge belongs to `account_id`,
is not `void`, and the allocation ≤ remaining net due (`view_charge_net`). Marks a charge
`paid` once allocations cover net due. `method ∈ {cash,card,cashapp,venmo,paypal,zelle,other}`.
Errors: `account_and_positive_amount_required`, `invalid_payment_method`, `issued_by_required`,
`allocations_required`, `invalid_allocation_row`, `allocation_sum_must_equal_payment_amount`,
`charge_not_found`, `charge_account_mismatch`, `charge_is_void`, `allocation_exceeds_net_due`.

---

## Billing — charge discounts  ⚠️ requires migration `0019`

### `GET /api/admin/billing/charge-discounts?charge_id=<uuid>&limit=20`
Success: `{ "ok":true, "rows": ChargeDiscountRow[] }`. Error: `charge_id_required`.
```ts
ChargeDiscountRow = { id; charge_id; discount_type:'flat'|'percent';
  flat_amount_cents?; percent_basis_points?; applied_amount_cents; label; reason?;
  created_by?; created_at? }
```

### `POST /api/admin/billing/charge-discounts`
Flat: `{ charge_id, discount_type:'flat', flat_amount_cents, label, reason?, created_by? }`
Percent: `{ charge_id, discount_type:'percent', percent_basis_points, label, reason?, created_by? }`
Success: `{ "ok":true, "discount_id", "applied_amount_cents", "net_due_cents": number|null }`.
**`applied_amount_cents` is computed by a DB trigger** (flat = `min(gross, flat)`, percent =
`floor(gross*bps/10000)`); the client sends a placeholder and reads the computed value back.
`net_due_cents` comes from `view_charge_net`. `label` required; `percent_basis_points` in
`1..10000`. Errors: `charge_id_required`, `invalid_discount_type`, `label_required`,
`invalid_flat_amount_cents`, `invalid_percent_basis_points`.

---

## Billing — receipts void / refund

### `POST /api/admin/billing/receipts/:receiptId/void`
Body `{ "void_reason" }` → `{ "ok":true, "receipt_id" }`. Soft-void (`voided_at`,
`void_reason`). Errors: `receipt_id_and_void_reason_required`, `receipt_not_found` (404),
`receipt_already_voided`.

### `POST /api/admin/billing/receipts/issue-for-refund`
Body `{ "payment_refund_id", "issued_by", "notes?" }`
→ `{ "ok":true, "receipt_id", "voided_money_in_receipt_id": uuid|null }`.
Requires an existing `payment_refunds` row; voids the active `money_in` receipt and inserts
`money_out_refund`. Errors: `payment_refund_id_and_issued_by_required`,
`payment_refund_not_found` (404), `refund_receipt_already_exists`.

---

## Billing — plan catalog (receipt prefill)  ⚠️ TU-api PR #68, not merged yet

Read-only. Same admin cookie / `x-admin-key` as every other `/api/admin/*` call. The receipts
Cash screen hides the plan picker if these routes 404 or fail.

### `GET /api/admin/billing/plans`
Active catalog rows only (`is_active = true`).
Success: `{ "ok":true, "plans": Plan[] }`. Empty catalog: `{ "ok":true, "plans": [] }`.
```ts
Plan = { id; name; plan_category:'group'|'private'|'hybrid';
  billing_cadence:'per_session'|'monthly'|'contract'|'custom';
  price_cents: number; is_active: true }
```

### `GET /api/admin/billing/subscriptions/current?participant_id=&account_id=`
At least one UUID required; send both when known. Prefer `participant_id`.
Success, no current enrollment: `{ "ok":true, "plan": null }`.
Success, enrolled: `{ "ok":true, "plan": Plan }` (`is_active` may be `false` if the catalog
row was later deactivated). Unknown / paused / ended access is `plan: null`, not 404.
Errors: `400` `participant_or_account_id_required` | `invalid_participant_id` |
`invalid_account_id`.

---

## Enrollment board and placeholders  ⚠️ sibling TU-api PR, not on develop yet

Dashboard Enrollment (`#enrollment`) codes against these routes. Same admin cookie /
`x-admin-key` as every other `/api/admin/*` call. If a route 404s or the request fails
to connect, the dashboard shows **API not available yet** and does not invent rows.

Creates return HTTP `201` with `{ ok:true, ... }`. Clients still key off `res.ok`.

### `GET /api/admin/billing/enrollment-board?status=enrolled|unenrolled|placeholder&q=`
Success: `{ "ok":true, "counts": EnrollmentCounts, "rows": EnrollmentRow[] }`.
Omit `status` for the full board. `q` is an optional name search.
```ts
EnrollmentCounts = { total; enrolled; unenrolled; placeholders }
EnrollmentRow = {
  participant_id; first_name; last_name; is_placeholder; placeholder_reason;
  dob_is_placeholder; waiver_signed; account_id; account_name;
  subscription: { id; plan_id; plan_name; status; start_date } | null
}
```

### `POST /api/admin/participants/placeholders`
Body:
```json
{ "first_name":"Jordan", "last_name":"Blake", "email?":"", "phone?":"",
  "date_of_birth?":"2012-01-01", "dob_is_placeholder?":true,
  "dob_placeholder_reason?":"Family did not know the date",
  "placeholder_reason":"Walk-in, paperwork later",
  "account_id?":"uuid", "account_name?":"Blake household",
  "plan_id?":"uuid", "start_date?":"2026-12-01",
  "create_initial_charge?":false }
```
Success `201`: `{ ok:true, participant:{ id, first_name, last_name, is_placeholder,
placeholder_reason, dob_is_placeholder }, account_id, subscription|null }`.
Send `account_id` **or** `account_name`, not both. A stand-in DOB requires
`dob_is_placeholder: true` plus `dob_placeholder_reason`. Optional `plan_id`
enrolls without creating a charge.

### `POST /api/admin/billing/subscriptions`
Name-based enrollment for an existing person. No initial charge.
Body `{ "participant_id", "account_id?", "plan_id", "start_date?", "create_initial_charge": false }`.
The dashboard always sends `create_initial_charge: false`. Omitting the flag on a paid
monthly plan lets the API create a charge.
Success `201`: `{ ok:true, subscription }`.
`409` if the participant already has an active subscription.

### `POST /api/admin/billing/subscription-plan-change`  ⚠️ sibling TU-api PR
Swap an existing subscription onto a different plan. No charge.
Body `{ "subscription_id", "plan_id", "effective_date?" }`. `effective_date` defaults to
today (`YYYY-MM-DD`) when omitted; the dashboard sends today.
Success `200`: `{ ok:true, subscription? }`.
4xx is shown on the enrollment row (`error` string when present). `404`/`501` is treated
as **API not available yet**.

---

## Scheduling v2 (Classes / Sessions)

Staff session list, generation, and later booking. `day_of_week` is ISO-8601
(`1` = Monday). `start_time` is America/New_York wall-clock. Generation is idempotent
on `(class_id, starts_at)`.

### `GET /api/admin/scheduling-v2/sessions`
Query: `start`, `end` (`YYYY-MM-DD`, both required together), `include_cancelled=true`,
`limit` (default 50, max 200), `offset`. Default window when omitted is the next 14
gym-local days. Dashboard always sends start/end and extends `end` by one UTC day so
late New York classes are included, then filters to the gym-local window.

Success `{ ok:true, start, end, limit, offset, rowCount, rows[] }`. Each row:

`id, starts_at, ends_at, session_label, schedule_template_id, class_id, notes,
cancelled_at, created_at, updated_at, capacity, booked_count, occupied_count,
open_count, waitlist_count`

`capacity` is `sessions.capacity` or `classes.capacity`. `occupied_count` is
`booked + attended + no_show`. `open_count` is `max(0, capacity - occupied_count)` or
`null` when capacity is unset.

### `GET /api/admin/scheduling-v2/sessions/:sessionId`
→ `{ ok:true, session }` (same object as a list row).
Errors: `invalid_session_id`, `session_not_found`.

### `POST /api/admin/scheduling-v2/generate-sessions`
Staff-only (`owner` / `front_desk`). Body all optional:

```json
{ "start": "2026-06-01", "end": "2026-06-28", "class_id": "uuid optional" }
```

Dashboard sends `{}` so the API uses gym-today through gym-today + 27 days.
Success `{ ok:true, start, end, created_count, skipped_count, created[] }`.
Retry: `created_count: 0` and `skipped_count` for already-present occurrences.
Errors: `invalid_start`, `invalid_end`, `end_must_be_on_or_after_start`,
`range_too_long`, `invalid_class_id`, `class_inactive`, `class_not_found`,
`403 forbidden` (finance).

### `GET /api/admin/scheduling-v2/sessions/:sessionId/bookings`
Roster. Query `limit`/`offset`. Success includes `capacity`, `occupied_count`,
`booked_count`, `waitlist_count`, and `rows[]` with `status`, `credit_state`, and
`participant: { id, full_name, email, is_placeholder }`.

### `POST /api/admin/scheduling-v2/sessions/:sessionId/bookings`
Body `{ "participant_id", "override": false }`. Full sessions waitlist (`200`,
`status: "waitlisted"`). Limited plans hold a credit on `booked`. `409 no_credit`
unless `override` is true.

### `POST /api/admin/scheduling-v2/bookings/:bookingId/cancel`
>3 elapsed hours before `starts_at` → `cancelled` and held credit released.
At or inside 3 hours → `late_cancelled` and held credit consumed.

### `POST /api/admin/scheduling-v2/bookings/:bookingId/check-in`
Marks `attended` and consumes a held credit. Repeat check-in is a no-op.
`waiver_warning: true` when the participant has no waiver row; check-in still succeeds.

### `POST /api/admin/scheduling-v2/bookings/:bookingId/no-show`
At or after `starts_at` only. Consumes a held credit. Before start → `booking_closed`.

### `GET /api/admin/scheduling-v2/participants/:participantId/credits`
Query: optional `session_id`, `week_start` (Eastern Monday).
`mode` is `limited` | `unlimited` | `none`. Gym week is America/New_York Monday.

### `POST /api/admin/scheduling-v2/participants/:participantId/credits/adjust`
Body `{ "quantity": 1, "reason": "makeup class", "week_start": "2026-12-14" }`.
Quantity is a non-zero signed integer. Reason required (1–500). `issued_by` is a
staff UUID for personal keys; shared `ADMIN_API_KEY` and cookie sessions leave it null.

### `GET /api/admin/scheduling-v2/reports/attendance?from&to`
Per-session booked / checked_in / no_shows / late_cancels. Max 92 days.

### `GET /api/admin/scheduling-v2/reports/participants?from&to`
Per-participant `classes_attended` and `credits_used` for the same window.

### `GET /api/admin/scheduling-v2/session-content`
List content rows. Query: `session_id`, `visibility`, `limit`, `offset`.
Staff see every visibility, including `members`.

### `GET /api/admin/scheduling-v2/sessions/:sessionId/content`
→ `{ ok:true, content: { id, session_id, notes, video_url, visibility, created_at, updated_at } }`.
`404 content_not_found` means no row yet.

### `POST /api/admin/scheduling-v2/sessions/:sessionId/content`
Creates the one content row. Body `{ notes?, video_url?, visibility? }`.
`visibility` defaults to `staff`. Notes max 8000 characters. `409 already_exists`.

### `PATCH /api/admin/scheduling-v2/sessions/:sessionId/content`
Partial update. Send `null` to clear `notes`. Shared `ADMIN_API_KEY` and cookie
sessions do not set a personal staff UUID (AUTH-1). The dashboard shows that
limitation instead of failing silently if the API requires an actor.

---

## Participants

### `GET /api/admin/participants/search?q=<text>&limit=8`
`q` length ≥ 2; `limit` 1..25 (default 8).
Success: `{ "ok":true, "rows": ParticipantSearchRow[] }`. Error: `query_min_length_2`.
```ts
ParticipantSearchRow = { participant_id; full_name; email?; cell_phone?; home_phone?;
  account_count; preferred_account_id?;
  accounts?: { account_id; role?; account_status?; account_primary_contact_name? }[] }
```
`preferred_account_id` favors an active `payer`/`guardian` membership.

### `POST /api/admin/participants/merge`
Body `{ "canonical_participant_id", "duplicate_participant_id" }` → `{ "ok":true }`.

---

## Reporting (read-only)

### `GET /api/admin/reporting/views/:slug`
Whitelisted views only. Query: `limit` (≤500), `offset` (≤100000), `sort` (per-view
allowlist), `order` (`asc|desc`), `start`/`end` (`YYYY-MM-DD` for views with a date column),
plus view-specific numeric filters (e.g. `revenue-waterfall-monthly`).
Success: `{ ok:true, slug, view, limit, offset, sort, order, start, end, filters, rowCount, rows[] }`.
Errors: `unknown_view` (+ `allowed[]`), `invalid_sort_column` (+ `allowedSort[]`),
`invalid_order`, `date_filter_not_supported_for_view`, `invalid_start_date_format`,
`invalid_end_date_format`, `invalid_date_range`, `invalid_filter_value`.

Slugs → views: `primary-kpis`, `payment-board`, `payment-reminders`, `orphan-waivers`,
`orphan-waiver-summary`, `charge-net`, `waiver-documents`, `participant-entitlements`,
`today-sessions`, `upcoming-access-issues`, `waiver-compliance-gaps`, `ar-aging`,
`payment-risk`, `revenue-waterfall-monthly`, `subscription-movement`,
`attendance-utilization-weekly`, `entitlement-burn`, `affiliate-performance`, `data-hygiene`.

`payment-board` columns (used by the receipts Lookup tab): `participant_id, account_id, name,
base_price, actual_price, paid, paid_date, next_due_date, days_late, charge_id,
expected_due_cents, allocated_cents`. Sortable: `name, days_late, next_due_date,
actual_price, base_price`.

### `GET /api/admin/reporting/summary/primary-kpis?month=YYYY-MM`
→ `{ ok:true, kpis: { month_start, month_end, expected_revenue_open_due_cents,
actual_revenue_net_cash_cents, total_visitors_present_checkins,
current_monthly_members_active_count } }`.

### `GET /api/admin/finance/monthly-summary?month=YYYY-MM`
→ `{ ok:true, summary: { month, month_start, month_end, revenue_cents, expenses_cents,
operating_delta_cents, deficit_to_cover_cents, owner_subsidy_cents } }`.

---

## Waivers / viewer

### `GET /api/admin/waivers?limit=50&offset=0`
→ `{ ok:true, limit, offset, rowCount, rows[] }` from `view_waiver_documents`.

### `GET /api/admin/waivers/:id`
→ `{ ok:true, waiverId, participantId, signatureUrl, documentPdfUrl, documentSha256,
locale, content_version, created_at, identity_snapshot }` (signed URLs, 5-min expiry).
Errors: `not_found` (404), `audit_not_found` (404).

People → Open signed PDF does not navigate to `documentPdfUrl`. That stored object is the
archived upload and can be an incomplete layout. The dashboard instead loads the matching
row from `GET /api/admin/reporting/views/waiver-documents` and the signature image from
`signatureUrl`, then builds a reading copy in the browser. The reading copy keeps waiver
ID, signed timestamp, content version, and locale off the waiver pages (ID is in the
footer) and puts those fields on a final optional metadata page. Download uses those same
bytes. The archived object and `documentSha256` are not rewritten. If the signature image
or the waiver row cannot be read, the panel shows an error and does not open a partial file.

### `GET /api/viewer/waiver-documents`  (Cloudflare Access, no admin key)
Same query options as `reporting/views/waiver-documents`; reads `view_waiver_documents`.
`503` if viewer access not configured (`viewer_access_not_configured`,
`viewer_allowlist_not_configured`); `401` if JWT invalid; `403` if email not allowlisted.

The waiver viewer does not call this route. It loads the same view through
`GET /api/admin/reporting/views/waiver-documents` with `x-admin-key` and only these params:
`sort` (`signed_at_utc` or `participant_full_name`), `order` (`asc|desc`), `limit=50`,
`offset`, plus `start` / `end` (`YYYY-MM-DD`) when a date is set. It does not send `q`.
Search filters the loaded page in the browser. `document_pdf_url` and `signature_image_url`
on each row are storage paths, not signed URLs. Opening a PDF remains
`GET /api/admin/waivers/:id` on dashboard People. This viewer does not call that detail route.

### Notifications (operator-triggered)
- `POST /api/admin/notifications/discord/payment-reminders` → `{ ok:true, posted:true, rowCount }`
- `POST /api/admin/notifications/discord/daily-digest` → `{ ok:true, posted:true, summary{...} }`
Errors: `discord_webhook_not_configured` (500), Discord HTTP failure (`502`).
