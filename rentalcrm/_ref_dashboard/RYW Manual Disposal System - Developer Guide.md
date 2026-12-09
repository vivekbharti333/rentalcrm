# RYW CRM — Manual Disposal (Lost Reason) System
## Developer Implementation Guide

**Purpose:** Replace the current free/manual lead disposal with an effort-gated disposal system. An agent may only mark a lead LOST by choosing a reason that itself certifies the work already done (e.g. *"Unreachable — 5 calls + 2 WhatsApp over 3 days"*). The server verifies the claimed effort before accepting the disposal. Generic one-click reasons ("Not interested", "No response") are removed.

**Design principle:** the reason label *is* the effort claim; the backend *is* the enforcement. The Angular UI only displays what the server allows — never trust client-side checks for the gates below.

**Stack:** Angular SPA + Java Spring Boot (`/rentalcrm/`), MySQL. All endpoints follow the existing convention: `POST /rentalcrm/<endpoint>` with body `{"payload": {...}}`, response envelope `{responseCode, responseMessage, payload/listPayload}` (200 = ok, 204 = no data, 400 = validation error with message).

---

## 1. Scope of changes

| Layer | Change |
|---|---|
| DB | 4 new tables + 1 config table + 2 new columns on `users` + 3 new columns on leads table |
| Backend | Reason master API, disposal options API, dispose API with gate validation, approval queue APIs, reopen detection on lead creation, contact-attempt logging API |
| Angular | "Log attempt" button on lead detail; new disposal dialog (grouped reasons, locked-state display, dynamic remark rules, conditional fields); team-leader approval queue page; "my disposed leads" reopen badges |
| Dashboard (RYW Sales Command) | No breaking change. New lead fields are additive — see §9 |

---

## 2. Database changes

### 2.1 `disposal_reasons` (master list — admin-editable, do NOT hardcode)

```sql
CREATE TABLE disposal_reasons (
  id                INT AUTO_INCREMENT PRIMARY KEY,
  reason_key        VARCHAR(40) NOT NULL UNIQUE,   -- e.g. UNREACHABLE_5C2W3D
  label             VARCHAR(160) NOT NULL,          -- exact text shown in dropdown
  category          VARCHAR(20) NOT NULL,           -- CONTACTABILITY | NOT_GENUINE | CUSTOMER_DECISION | TIMING | PAYMENT | TRUST_CONCERN | QUALIFICATION
  applies_to        VARCHAR(10) NOT NULL DEFAULT 'BOTH',  -- RENTAL | ACTIVITY | BOTH — dropdown filters by the lead's category type
  sort_order        INT NOT NULL DEFAULT 0,
  active            TINYINT(1) NOT NULL DEFAULT 1,

  -- gates
  early_allowed     TINYINT(1) NOT NULL DEFAULT 0,  -- may be used before min_lead_age_hours
  min_attempts_json VARCHAR(500) NULL,              -- e.g. {"CALL":5,"WHATSAPP":2,"DAYS":3} or NULL
  required_fields   VARCHAR(300) NULL,              -- comma list: duplicateOfLeadId,competitorName,competitorPrice,...
  remark_hint       VARCHAR(300) NOT NULL,          -- placeholder text telling agent what the remark must contain

  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);
```

### 2.2 `disposal_config` (all thresholds tunable without redeploy)

```sql
CREATE TABLE disposal_config (
  config_key   VARCHAR(60) PRIMARY KEY,
  config_value VARCHAR(200) NOT NULL
);

INSERT INTO disposal_config VALUES
 ('min_lead_age_hours',      '72'),     -- no disposal younger than this (except early_allowed reasons)
 ('high_value_threshold',    '15000'),  -- est. value (₹) above which disposal needs team-leader approval
 ('attempt_window_days',     '7'),      -- attempts counted within this rolling window
 ('reopen_window_days',      '90'),     -- same mobile returning within this window = reopened lead
 ('remark_min_length',       '10'),
 ('payment_followup_count',  '3');
```

### 2.3 `lead_contact_attempts` (the evidence trail — powers the gates)

```sql
CREATE TABLE lead_contact_attempts (
  id           BIGINT AUTO_INCREMENT PRIMARY KEY,
  lead_id      BIGINT NOT NULL,
  login_id     VARCHAR(30) NOT NULL,           -- who made the attempt
  attempt_type VARCHAR(20) NOT NULL,           -- CALL | WHATSAPP | SMS | PAYMENT_FOLLOWUP
  outcome      VARCHAR(40) NULL,               -- RINGING_NO_ANSWER | SWITCHED_OFF | WRONG_NUMBER | SPOKE | MESSAGE_SENT | LINK_SENT ...
  note         VARCHAR(300) NULL,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (lead_id), INDEX (login_id), INDEX (created_at)
);
```

One click = one row. The Angular lead screen gets a small "Log attempt" bar (Call / WhatsApp / SMS / Payment follow-up) with an optional outcome picker. This is deliberately low-friction — 2 seconds per attempt — but it makes every effort claim verifiable.

### 2.4 `disposal_audit` (immutable record of every disposal)

```sql
CREATE TABLE disposal_audit (
  id               BIGINT AUTO_INCREMENT PRIMARY KEY,
  lead_id          BIGINT NOT NULL,
  disposed_by      VARCHAR(30) NOT NULL,
  reason_key       VARCHAR(40) NOT NULL,
  remark           TEXT NULL,
  extra_json       TEXT NULL,                  -- competitor name/price, duplicateOfLeadId, quoted price, budget...
  lead_age_hours   INT NOT NULL,
  attempts_json    TEXT NOT NULL,              -- snapshot: {"CALL":5,"WHATSAPP":2,"DAYS":3}
  est_value        DECIMAL(10,2) NULL,
  approval_status  VARCHAR(15) NOT NULL DEFAULT 'AUTO',  -- AUTO | PENDING | APPROVED | REJECTED
  approved_by      VARCHAR(30) NULL,
  approved_at      DATETIME NULL,
  reverted_at      DATETIME NULL,              -- set if a reopened lead is reactivated
  created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (lead_id), INDEX (disposed_by), INDEX (approval_status)
);
```

### 2.5 Column additions

```sql
ALTER TABLE leads
  ADD COLUMN lost_reason_key      VARCHAR(40) NULL,
  ADD COLUMN lost_remark          TEXT NULL,
  ADD COLUMN reopened_from_lead_id BIGINT NULL;   -- set automatically, see §7

ALTER TABLE users
  ADD COLUMN can_dispose     TINYINT(1) NOT NULL DEFAULT 1,  -- 0 = all disposals need approval
  ADD COLUMN is_suspended_dispose TINYINT(1) NOT NULL DEFAULT 0;
```

Keep the existing `lostReason`/`lostRemark` response fields mapped to `lost_reason_key`/`lost_remark` so the dashboard keeps working unchanged (§9).

---

## 3. Reason master data (seed)

```sql
INSERT INTO disposal_reasons
 (reason_key, label, category, sort_order, early_allowed, min_attempts_json, required_fields, remark_hint) VALUES
-- B. Not genuine — the only fast disposals
('SPAM_TEST_ABUSE',   'Spam / test / abusive enquiry', 'NOT_GENUINE', 10, 1, NULL, NULL,
 'What happened on the verification call'),
('DUPLICATE_LEAD',    'Duplicate lead — merged with existing', 'NOT_GENUINE', 20, 1, NULL, 'duplicateOfLeadId',
 'Original lead ID is required'),

-- A. Contactability
('WRONG_NUMBER',      'Wrong / invalid number', 'CONTACTABILITY', 30, 0, '{"CALL":2,"DAYS":2}', NULL,
 'What the response was (does not exist / stranger answered / invalid)'),
('SWITCHED_OFF_3D',   'Switched off — 3 consecutive days', 'CONTACTABILITY', 40, 0, '{"CALL":3,"DAYS":3}', NULL,
 'The 3 attempt dates'),
('UNREACHABLE_5C2W3D','Unreachable — 5 calls + 2 WhatsApp over 3 days', 'CONTACTABILITY', 50, 0, '{"CALL":5,"WHATSAPP":2,"DAYS":3}', NULL,
 'Dates and times of the last 3 attempts'),

-- C. Customer decision
('COMPETITOR_AFTER_MATCH','Booked with competitor — after price-match attempt', 'CUSTOMER_DECISION', 60, 0, '{"CALL":2}', 'competitorName,competitorPrice',
 'Competitor name + their quoted price (required for pricing intelligence)'),
('PRICE_AFTER_BEST_OFFER','Price too high — after best offer rejected', 'CUSTOMER_DECISION', 70, 0, '{"CALL":2}', 'finalQuotedPrice,customerBudget',
 'Final price you quoted vs customer budget'),
('CHOSE_OTHER_ACTIVITY','Chose a different activity — after full pitch', 'CUSTOMER_DECISION', 80, 0, '{"CALL":1}', NULL,
 'What they chose instead and why'),
('TRIP_CANCELLED',    'Goa trip cancelled / postponed', 'CUSTOMER_DECISION', 90, 0, '{"CALL":1}', NULL,
 'Reason if shared + new dates if postponed'),
('GROUP_DROPPED',     'Group size dropped — plan fell through', 'CUSTOMER_DECISION', 100, 0, '{"CALL":1}', NULL,
 'Original vs final headcount'),

-- D. Timing
('NO_SLOT_3_ALT',     'No slot — after 3 alternative dates/times offered', 'TIMING', 110, 0, '{"CALL":1}', NULL,
 'The 3 alternative date/slot options you offered'),
('TOO_LAST_MINUTE',   'Too last-minute — requested slot departed/full', 'TIMING', 120, 0, NULL, NULL,
 'What was requested vs what was available'),

-- E. Payment
('ADVANCE_UNPAID_3FU','Advance unpaid — after 3 payment follow-ups', 'PAYMENT', 130, 0, '{"PAYMENT_FOLLOWUP":3,"DAYS":2}', NULL,
 'Follow-up dates + amount pending'),
('PAYMENT_FAILED_GAVE_UP','Payment failing — customer gave up', 'PAYMENT', 140, 0, '{"CALL":1}', NULL,
 'Failure reason + alternate payment modes offered'),

-- F. Trust & concerns (genuine objections — high business-intelligence value)
('TRUST_ONLINE_PAYMENT','Trust issue — afraid of paying advance online (scam fear)', 'TRUST_CONCERN', 150, 0, '{"CALL":1}', NULL,
 'What assurance you offered (pay-at-venue option / partial advance / company & GST details shared)'),
('NEGATIVE_REVIEWS',   'Backed out after reading negative reviews', 'TRUST_CONCERN', 160, 0, '{"CALL":1}', NULL,
 'Which platform + which review/concern was mentioned'),
('SAFETY_CONCERN',     'Safety concern — water/activity fear (non-swimmer, kids, elderly)', 'TRUST_CONCERN', 170, 0, '{"CALL":1}', NULL,
 'The exact concern + what safety info you shared (life jackets, guides, age rules)'),
('WEATHER_WORRY',      'Weather / sea-condition worry — did not want to risk cancellation', 'TRUST_CONCERN', 180, 0, '{"CALL":1}', NULL,
 'What they asked + the refund/reschedule policy you shared'),
('REFUND_POLICY_CONCERN','Not comfortable with cancellation / refund policy', 'TRUST_CONCERN', 190, 0, '{"CALL":1}', NULL,
 'Which term was the problem + what flexibility you offered'),

-- G. Logistics & expectation gaps
('LOCATION_TOO_FAR',   'Pickup point too far / no transport from hotel', 'TIMING', 200, 0, '{"CALL":1}', NULL,
 'Hotel area + what transport/pickup alternative you offered'),
('FLIGHT_TIMING_CLASH','Clashes with flight / train / check-out timing', 'TIMING', 210, 0, NULL, NULL,
 'Their schedule vs the slots you offered'),
('PRICE_EXPECTATION_MISMATCH','Expected a much lower price (ad/promo expectation)', 'CUSTOMER_DECISION', 220, 0, '{"CALL":1}', NULL,
 'Price they expected vs actual price quoted'),
('FAMILY_NOT_AGREED',  'Family / spouse / group did not agree', 'CUSTOMER_DECISION', 230, 0, '{"CALL":1}', NULL,
 'Who objected and why (if shared)'),
('MEDICAL_HEALTH',     'Medical / health reason (pregnancy, injury, seasickness)', 'CUSTOMER_DECISION', 240, 0, NULL, NULL,
 'Brief detail + whether rescheduling was offered'),
('HOTEL_AGENT_BOOKED', 'Booked through hotel / travel agent instead', 'CUSTOMER_DECISION', 250, 0, '{"CALL":1}', NULL,
 'Which hotel/agent + price if known'),
('CUSTOMIZATION_NOT_POSSIBLE','Wanted arrangements we do not provide (decor, cake, route, drone…)', 'CUSTOMER_DECISION', 260, 0, NULL, NULL,
 'Exactly what they wanted (feeds the product team)');

-- Segment applicability (rows above default to BOTH; narrow the segment-specific ones)
UPDATE disposal_reasons SET applies_to='RENTAL'   WHERE reason_key IN ('GROUP_DROPPED','CUSTOMIZATION_NOT_POSSIBLE');
UPDATE disposal_reasons SET applies_to='ACTIVITY' WHERE reason_key IN ('ACTIVITY_NOT_ELIGIBLE','GROUP_MIXED_PREFERENCES');

-- H. Segment-specific reasons
INSERT INTO disposal_reasons
 (reason_key, label, category, applies_to, sort_order, early_allowed, min_attempts_json, required_fields, remark_hint) VALUES
-- Rentals only (yacht / cruise / boat charters)
('EVENT_CANCELLED',    'Celebration / event itself called off (birthday, proposal, corporate)', 'CUSTOMER_DECISION', 'RENTAL', 270, 0, '{"CALL":1}', NULL,
 'What the occasion was + whether rescheduling was offered'),
('FLEET_SIZE_MISMATCH','No boat available for the group size (too large / too small)', 'CUSTOMER_DECISION', 'RENTAL', 280, 0, NULL, NULL,
 'Group size + the boat options you offered'),
('BUDGET_NOT_APPROVED','Corporate / group budget not approved internally', 'CUSTOMER_DECISION', 'RENTAL', 290, 0, '{"CALL":1}', NULL,
 'Whose approval was pending + the amount'),
-- Activities only (water sports etc.)
('ACTIVITY_NOT_ELIGIBLE','Not eligible for the activity — age / weight / health limit', 'QUALIFICATION', 'ACTIVITY', 300, 1, NULL, NULL,
 'Which limit applied (age / weight / health) + the customer detail'),
('GROUP_MIXED_PREFERENCES','Group wanted different activities — could not align on one package', 'CUSTOMER_DECISION', 'ACTIVITY', 310, 0, '{"CALL":1}', NULL,
 'What each side wanted + the combo options you offered');
```

**Dropdown filtering:** the disposal dialog shows only reasons whose `applies_to` is `BOTH` or matches the lead's category type (Rentals → `RENTAL`, Activities → `ACTIVITY`). Use the lead's existing `categoryTypeName`/category field to decide.

**Remove from the live system:** "Not interested", "No response", "Busy", "Call later", and any other generic reason. If a reason does not certify effort, it does not exist.

---

## 4. Server-side gate logic (the heart of the system)

Every disposal goes through these gates **in order**. First failing gate returns `responseCode: 400` with a specific `responseMessage` the UI shows verbatim.

```
Gate 0 — Lead state:      lead exists, agent owns it (or management), status not already WON/LOST
Gate 1 — Age:             leadAgeHours >= config.min_lead_age_hours  (skip if reason.early_allowed = 1)
                          → 400 "Lead is only 26h old. Work the full follow-up cycle (72h) before this disposal."
Gate 2 — Attempts:        if reason.min_attempts_json set, count lead_contact_attempts
                          within attempt_window_days by this agent on this lead:
                            - count by attempt_type >= each required number
                            - "DAYS" = distinct calendar days with >= 1 attempt (any type)
                          → 400 "This reason needs 5 calls + 2 WhatsApp over 3 days. Logged so far: 2 calls, 0 WhatsApp, 1 day."
Gate 3 — Remark & fields: remark length >= remark_min_length;
                          each required_fields entry present and validated:
                            duplicateOfLeadId → existing lead with same customer mobile, not this lead
                            competitorPrice / finalQuotedPrice / customerBudget → numeric > 0
                          → 400 with the specific missing field
Gate 4 — Approval:        if est_value >= high_value_threshold  OR  users.can_dispose = 0:
                          do NOT close; create disposal_audit row with approval_status='PENDING',
                          notify team leader → response 200 with payload {pendingApproval: true}
Gate 5 — Commit:          set status=LOST, lost_reason_key, lost_remark, changeStatusDate=now;
                          insert disposal_audit (AUTO or APPROVED); return 200
```

`est_value` = `GREATEST(bookingAmount, totalAmount, quoted amount)` — whatever the lead carries; if empty, treat party size × category average as the estimate (simple heuristic is fine).

---

## 5. API specification

### 5.1 Log a contact attempt
`POST /rentalcrm/logContactAttempt`
```json
{"payload": {"leadId": 12843, "loginId": "9765432109", "roleType": "SALE EXECUTIVE",
             "attemptType": "CALL", "outcome": "RINGING_NO_ANSWER", "note": ""}}
```
→ `200`. Rate-guard: max 1 attempt row per lead per 60 seconds (prevents gate gaming by rapid-fire logging; real attempts take time).

### 5.2 Get disposal options for a lead
`POST /rentalcrm/getDisposalOptions`
```json
{"payload": {"leadId": 12843, "loginId": "9765432109", "roleType": "SALE EXECUTIVE"}}
```
→ `200` with:
```json
{"payload": {
  "leadAgeHours": 26,
  "estValue": 18500,
  "attempts": {"CALL": 2, "WHATSAPP": 0, "SMS": 0, "PAYMENT_FOLLOWUP": 0, "DAYS": 1},
  "approvalNeeded": true, "approvalThreshold": 15000,
  "reasons": [
    {"reasonKey": "SPAM_TEST_ABUSE", "label": "Spam / test / abusive enquiry", "category": "NOT_GENUINE",
     "eligible": true, "lockedReason": null, "requiredFields": [], "remarkHint": "What happened on the verification call"},
    {"reasonKey": "UNREACHABLE_5C2W3D", "label": "Unreachable — 5 calls + 2 WhatsApp over 3 days",
     "category": "CONTACTABILITY", "eligible": false,
     "lockedReason": "Needs 5 calls + 2 WhatsApp over 3 days. Logged: 2 calls, 0 WhatsApp, 1 day.",
     "requiredFields": [], "remarkHint": "Dates and times of the last 3 attempts"}
  ]
}}
```
The UI renders this verbatim: eligible reasons selectable, locked reasons greyed with `lockedReason` as the explainer. **The agent can always see exactly what work unlocks each reason** — that transparency is what redirects effort back into the lead.

### 5.3 Dispose the lead
`POST /rentalcrm/disposeLead`
```json
{"payload": {"leadId": 12843, "loginId": "9765432109", "roleType": "SALE EXECUTIVE",
             "lostReasonKey": "COMPETITOR_AFTER_MATCH",
             "lostRemark": "Booked with SeaSplash for 1400/person, we quoted 1600",
             "extra": {"competitorName": "SeaSplash", "competitorPrice": 1400}}}
```
- All §4 gates run again here (never rely on 5.2's pre-check).
- Failure → `400` + the gate message.
- Gate-4 path → `200`, `payload: {"pendingApproval": true, "disposalId": 77}` — lead stays in agent's pool flagged "disposal pending".
- Success → `200`, `payload: {"disposed": true}`.

### 5.4 Approval queue (team leader / admin)
- `POST /rentalcrm/getDisposalApprovalList` → pending rows with lead summary, attempts snapshot, agent name.
- `POST /rentalcrm/approveDisposal` `{disposalId, loginId, roleType}` → runs Gate-5 commit, sets `approval_status='APPROVED'`, `approved_by/at`.
- `POST /rentalcrm/rejectDisposal` `{disposalId, rejectNote}` → audit `REJECTED`, lead returns to agent's follow-up pool, agent sees rejection note on the lead.

### 5.5 Contact-attempt history for a lead
`POST /rentalcrm/getLeadAttemptHistory` `{leadId}` → rows from `lead_contact_attempts` newest-first (also shown in the disposal dialog so the agent sees their own trail).

---

## 6. Angular UI changes

### 6.1 Lead detail — "Log attempt" bar
Four small buttons beside the existing call/WhatsApp actions: **Call · WhatsApp · SMS · Payment follow-up** → optional outcome picker → fires 5.1. Show today's attempt count as a chip ("Today: 2 calls, 1 WA").

### 6.2 Disposal dialog (replaces current LOST flow)
1. On open → call 5.2. Show a compact summary header: lead age, attempts logged, est. value, "approval required" badge if applicable.
2. Reasons grouped by category (Not genuine / Contactability / Customer decision / Timing & logistics / Payment / Trust & concerns), **filtered by the lead's type** — a yacht-rental lead never shows activity-only reasons and vice versa (`applies_to` column, §3).
   - Eligible → normal radio option.
   - Locked → greyed, with the `lockedReason` text under it (e.g. "Needs 5 calls + 2 WhatsApp over 3 days. Logged: 2 calls, 0 WhatsApp, 1 day.").
3. On reason select → remark textarea with `remarkHint` as placeholder; render one small input per `requiredFields` entry (Duplicate → lead ID field with mobile-matched lookup; Competitor → name + price fields; Price → quoted + budget fields).
4. Submit → 5.3. On `pendingApproval`, toast: *"High-value lead — sent to team leader for approval."* On 400, show the server message inline and keep the dialog open.
5. If no reason is eligible (young lead, no attempts), show a callout: **"This lead still has work left. Log attempts as you make them — each attempt brings disposal options closer."** Never offer a bypass.

### 6.3 Team-leader approval queue
New menu item "Disposal approvals" (permission-gated). Table: lead, customer, est. value, agent, reason, remark, attempts snapshot, age → Approve / Reject (reject needs a note).

### 6.4 Reopen badges
On any lead list, if `reopened_from_lead_id` is set → badge "Reopened after disposal" + tooltip naming the agent who disposed it and the reason used.

---

## 7. Reopen detection (automatic accountability)

On **lead create** (manual, web, or import), normalize the mobile number (strip country code) and look up `leads` for the same mobile with `status='LOST'` and `changeStatusDate` within `reopen_window_days`:

- If found → set new lead's `reopened_from_lead_id = <old id>`, and set old audit row `reverted_at = now`.
- This powers the per-agent **reopen rate** — the single best laziness detector. An agent who disposes real leads will have customers coming back through the web form; the system now catches it automatically.

---

## 8. Management rules to configure (no code)

| Rule | Where |
|---|---|
| Min lead age before disposal: 72h (tune 48–96) | `disposal_config.min_lead_age_hours` |
| High-value approval threshold: ₹15,000 | `disposal_config.high_value_threshold` |
| Suspend an agent's disposal rights (audit finding) | `users.can_dispose = 0` → every disposal goes to approval |
| Weekly audit: re-call 5–10 disposed leads per agent | Management process, uses `disposal_audit` |
| Disposed within 24h of creation (non-spam) = red flag | Dashboard metric, see §9 |

Suggested audit query:

```sql
SELECT a.disposed_by, a.reason_key, a.lead_age_hours, a.est_value, l.customeName, l.customerMobile, a.created_at
FROM disposal_audit a JOIN leads l ON l.id = a.lead_id
WHERE a.created_at >= CURDATE() - INTERVAL 7 DAY
ORDER BY a.disposed_by, a.created_at DESC;
```

---

## 9. Dashboard (RYW Sales Command) integration

The dashboard already reads `lostReason` / `lostRemark` / `changeStatusDate` from the lead list payloads — **keep those exact field names** mapping to `lost_reason_key` (or the label; key preferred — stable) and `lost_remark`. No breaking change.

New fields are additive — include them in `getAllLeadList` / `getWonLeadList` / `getLeadListByStatus` row payloads when available:

| Field | Type | Meaning |
|---|---|---|
| `lostReason` | string | reason_key (e.g. `UNREACHABLE_5C2W3D`) or label |
| `lostRemark` | string | agent remark |
| `reopenedFromLeadId` | number \| null | set when this lead reopened a disposed one |
| `disposalApprovedBy` | string \| null | approver pseudo/loginId, if approval flow was used |

Once live, the dashboard will surface: disposal-reason mix per agent, **speed-to-dispose red flags** (disposed < 24h), **reopen rate per agent**, and approval-queue aging. The Lost Analysis panel consumes `lostReason` automatically — no dashboard redeploy needed for the basics.

---

## 10. Testing checklist

**Gates**
1. Dispose a 1-day-old lead with `UNREACHABLE_5C2W3D` → 400 age message.
2. Same lead with `SPAM_TEST_ABUSE` → allowed (early_allowed) with remark.
3. `DUPLICATE_LEAD` without `duplicateOfLeadId` → 400; with an ID of a lead having a different mobile → 400; correct match → 200.
4. Log 4 calls + 1 WhatsApp over 2 days, try `UNREACHABLE_5C2W3D` → 400 listing exact shortfall; log the missing attempts → 200.
5. Rapid-fire 10 attempt logs in 1 minute → rate-guard allows only 1.
6. Remark of 3 characters → 400.
7. `COMPETITOR_AFTER_MATCH` without competitor price → 400; complete → 200; audit row contains `extra_json`.

**Approvals**
8. Dispose lead with est. value ₹18,000 → `pendingApproval: true`, lead still open, flagged.
9. Team leader approves → status flips to LOST, `approved_by` recorded.
10. Team leader rejects → lead back in agent pool with rejection note.
11. Set `users.can_dispose = 0` for an agent → even a ₹500 disposal requires approval.

**Reopen**
12. Dispose a lead, then create a new lead with same mobile (different country-code format) → new lead flagged, audit `reverted_at` set.

**Regression**
13. WON flow untouched (status changes to WON exactly as today).
14. All lead list endpoints still return 200 and include `lostReason`/`lostRemark` on disposed rows.
15. Dashboard Lost Analysis shows the new reason labels with no code change.

---

## 11. Rollout plan (2–3 weeks, low risk)

| Phase | Duration | What happens |
|---|---|---|
| 0. Schema + master data | 1 day | Tables, seed reasons, config defaults. No behavior change. |
| 1. Attempt logging live | 3–4 days | "Log attempt" bar ships. Agents start building trails. Disposal still works the old way, but every old-style disposal is logged to `disposal_audit` (shadow mode). |
| 2. Gates ON | — | Age, attempt, remark, required-field gates enforced. Approval flow live. Old generic reasons removed. |
| 3. Accountability loop | ongoing | Weekly audit process starts; reopen detection live; dashboard metrics reviewed with the team every week. |

**Shadow-mode week matters:** it shows you who *would have* been blocked and how often, so you can tune `min_lead_age_hours` and attempt counts with real data before enforcement day — and the team gets warned the rules are coming.

**Communication to the floor (suggested):** "Disposal reasons now describe the work, not the excuse. The system only lets you close what you have genuinely worked. Log your attempts — they are your proof of effort, and effort is what gets recognized."

---

## 12. Non-goals / explicit decisions

- WON-side flow is untouched; this system only governs the LOST/manual-disposal path.
- Reasons live in the DB, not code — management can reword labels or adjust thresholds without a release. (Keep `reason_key` stable; only edit `label`.)
- Attempt logging is trusted-but-audited, not telephony-verified. If you later add a dialer/click-to-call, pipe real call logs into `lead_contact_attempts` and the gates get stronger for free.
