# RYW Sales Command — CRM Integration Guide

**For:** CRM Developer (Angular frontend + Java Spring Boot backend)
**From:** Dashboard build team
**Date:** September 2026

---

## 1. What was built — in one paragraph

**RYW Sales Command** is a standalone analytics web application that sits **on top of** your existing CRM. It does **not** replace, modify, or share code with the CRM. It reads lead and user data through the **same REST APIs your Angular app already uses** (`https://romeyourway.work/rentalcrm/`), computes all sales/lead metrics server-side, and renders dashboards for sales executives and management. The only data it stores on its own is **target configuration** (per-agent daily/weekly/biweekly/monthly targets, week-off day, team overrides) — nothing else.

```
┌─────────────┐      HTTPS/JSON       ┌──────────────────────┐     HTTPS/JSON     ┌─────────────────────────┐
│   Browser    │ ◄──────────────────► │  Sales Command        │ ◄────────────────► │  Your CRM (unchanged)    │
│  (React UI)  │                      │  backend (Hono/tRPC)  │   existing APIs    │  Angular + Spring Boot   │
└─────────────┘                      └──────────────────────┘                    └─────────────────────────┘
                                            │
                                            ▼
                                     Own MySQL DB
                                     (2 tables: targets, config)
                                     — never touches CRM DB
```

---

## 2. The two fears, answered directly

### "Development language difference" — not a problem

The dashboard is TypeScript/React. Your CRM is Java/Angular. **These never merge.** They communicate over HTTP with JSON payloads — the exact same contract your Angular frontend already uses when it calls `/rentalcrm/*`. There is no code to port, no shared build, no dependency conflict. Think of the dashboard as another client of your CRM API, like a mobile app would be.

### "Database difference" — not a problem

The dashboard's MySQL database contains exactly **two tables**, both belonging to the dashboard, both storing only settings:

| Table | Purpose | Columns |
|---|---|---|
| `agent_targets` | Per-agent / per-month target overrides | `id`, `agent_pseudo`, `month`, `daily`, `weekly`, `biweekly`, `monthly` |
| `app_config` | Global settings (key-value) | `config_key`, `config_value` (weekOffDay, defaultTargets, teamTargets) |

**All lead data comes from your CRM API, live.** Nothing is copied, migrated, or synced into the dashboard's database. There is no ETL, no nightly job, no data duplication risk. If the dashboard is switched off, your CRM is completely untouched.

### Risk profile

- **Read-only against your CRM.** The dashboard never calls any write endpoint of the CRM.
- **Auth passes through your CRM.** Users log in with their existing CRM credentials (`doLogin`); the dashboard keeps the JWT server-side and uses it to scope data by role (SUPERADMIN / ADMIN / TEAM LEADER / SALE EXECUTIVE), exactly like your CRM does.
- **CORS is irrelevant.** Your CRM correctly blocks cross-origin browser calls — that's why all CRM calls are made server-to-server from the dashboard backend, where CORS does not apply.

---

## 3. Integration options (pick one)

### Option A — Recommended: keep it as a companion app, link from CRM menu

1. The dashboard is published at its own URL (one click from the version card — `publish` button).
2. In the CRM Angular app, add one sidebar menu item — e.g. under *Performance Management* → "Sales Command" — that opens the dashboard URL in a new tab (or embeds it in an `<iframe>` inside a CRM page if you prefer it in-place).
3. Users log in once with their CRM login ID and password. Role-based scoping happens automatically: sales executives see only themselves; SUPERADMIN/ADMIN/TEAM LEADER see the whole team plus per-agent drill-downs.

**Total CRM code change: one menu entry.** Nothing else.

### Option B — Seamless auto-login (optional, later)

If you want CRM users to land in the dashboard without re-entering credentials: after `doLogin`, your Angular app can pass the CRM JWT to the dashboard backend via a one-time handoff (POST the JWT to the dashboard's session endpoint over HTTPS, receive a dashboard session, redirect). ~30 lines on your side. Not required for launch.

### Option C — Port everything into the CRM (not recommended, but fully specified)

Only choose this if management insists all code lives in the CRM repo. In that case:

- **Backend:** port the metric logic (documented in §6) into Java services reading your `lead`/`user` tables directly. Every metric below is precisely defined so a Java developer can implement it without guessing.
- **Frontend:** rebuild the panels as Angular components (the React components are simple presentational code; layouts are described per panel).
- **Effort estimate:** 2–4 weeks. Option A gives you the same business value with ~1 hour of work.

---

## 4. CRM API surface the dashboard consumes (all existing, no changes needed)

Base URL: `https://romeyourway.work/rentalcrm/`
Auth: `Authorization: Bearer <JWT>` from `doLogin`. All endpoints are `POST` with envelope `{"payload": {...}}`, response `{payload | listPayload, responseCode, responseMessage, totalNumber}`. `responseCode 200` = data, `204` = empty (not an error).

| Endpoint | Payload essentials | Used for |
|---|---|---|
| `doLogin` | `loginId`, `password` | User auth + role detection |
| `getAllLeadList` | `requestedFor: "ALL"`, role scoping (`superadminId`, `adminId`, `teamleaderId`/`createdBy` by role) | Open leads (INFO + ENQUIRY) |
| `getWonLeadList` | `requestedFor: "CUSTOM"`, `firstDate`, `lastDate` | Won leads (conversions) |
| `getLeadListByStatus` | `status`: `LOST` / `ASSIGNED` / `HOT` | Disposals + pipeline |
| `getFollowupLeadList` | `requestedFor`: `FOLLOWUP_ONE` / `FOLLOWUP_TWO` / `FOLLOWUP_THREE` / `PENDING_CLOSURE` | Follow-up pool by stage (stage is **endpoint-derived**, not a lead field) |
| `getLeadListBySecondStatus` | `secondStatus`: `PENDING_PAYMENT` / `IMPORTANT` | Pending payment, important flags |
| `getUserDetails` | role scoping | Agent registry + roles |

**Lead fields consumed:** `id`, `bookingId`, `categoryTypeName`, `category`, `superCategory`, `pickupDateTime` (requirement date, epoch ms), `customeName`, `customerMobile`, `actualAmount`, `totalAmount`, `bookingAmountWithGst`, `status`, `secondStatus`, `leadOrigine` (Call/WhatsApp/WEBSITE/Email), `leadType`, `nextFollowupDate`, `createdAt`, `updatedAt`, `changeStatusDate` (conversion/closure date), `pseudoName` (owning agent), `createdByName`.

---

## 5. Small CRM changes that would multiply the dashboard's value

Ordered by priority. P0 items are small (hours, not days) and directly unlock analytics the user has already asked for.

### P0 — Add a mandatory lost reason on disposal

Today the CRM stores **no reason** when a lead is disposed. The dashboard currently *derives* disposal classes from dates (same-day decline, auto-closed after date crossed, died during follow-up…). Real reasons are far more actionable for feedback and training.

**Database:**
```sql
ALTER TABLE lead
  ADD COLUMN lost_reason VARCHAR(64) NULL,
  ADD COLUMN lost_remark VARCHAR(255) NULL;
```

**Angular:** on the dispose/close action, show a mandatory dropdown before status becomes `LOST`:
- Price too high
- Chose competitor
- Plan cancelled / dates changed
- No response from customer
- Budget issue
- Duplicate / junk lead
- Other (+ remark text)

**API:** accept `lostReason`, `lostRemark` in the status-change endpoint; return them in all lead list payloads. The dashboard will automatically replace derived classes with real reasons (a one-line mapping change on our side — just tell us the field names).

### P0 — Requirement (pickup) date discipline

Known behavior gap: agents avoid entering the pickup date because it creates accountability. Without it, same-day-requirement analytics, auto-close detection, and follow-up aging all degrade.

Two enforcement options (choose either or both):
1. **Hard gate:** block status transition to `WON` unless `pickupDateTime` is set. Also prompt for it when a lead enters any follow-up stage.
2. **Soft gate (already live in the dashboard):** leads open > 24h with no pickup date are flagged per agent in **Follow-up Health → "No requirement date"** and in the management **Attention Required** alerts. Managers can chase these daily. When you later add the hard gate, this count should drop to zero.

### P1 — Read-only service account for the dashboard

Currently the dashboard can be used with any CRM login. For hygiene, create a dedicated user (e.g. `dashboard@ryw`) with read-only access to lead/user endpoints. Benefits: auditability, no dependency on a personal account, easy revocation.

### P1 — Automation upsert endpoint (needed for the WhatsApp automation, §7)

A single new endpoint lets the upcoming automation fill lead data without human entry:

```
POST /rentalcrm/upsertLeadDetails
{ "payload": {
    "customerMobile": "9876543210",          // required, normalized 10-digit
    "pickupDateTime": 1760488200000,          // epoch ms, optional
    "packageName": "Golden Horizon Dinner Party", // optional
    "source": "WHATSAPP",                     // CALL | WHATSAPP
    "agentLoginId": "9XXXXXXXXX",             // who owns the lead
    "note": "auto-captured from WhatsApp"
}}
```

Behavior contract:
- If an **open** lead exists for that mobile → update `pickupDateTime` / category if provided, append the note to history. Return `leadId`.
- If none exists → create a new ENQUIRY lead against the agent, return new `leadId`.
- Idempotent: same payload twice = same result, no duplicates.
- Auth: the service account JWT (P1).

### P2 — CORS (only if ever needed)

Not needed today (all dashboard→CRM calls are server-to-server). If you later want browser-direct calls for some feature, whitelist the dashboard's origin for `GET/POST` on the `/rentalcrm/*` paths above.

---

## 6. Metric definitions (for reference or Option C port)

All calendar math in **Asia/Kolkata**. Weeks start Monday. Biweekly = 1st–15th and 16th–month end. Working days exclude the configured weekly off day.

| Metric | Definition |
|---|---|
| Leads received | `createdAt` within period, per agent (`pseudoName`) |
| Conversions (won) | `status = WON` and `changeStatusDate` within period |
| Sales amount | Σ `actualAmount` (fallback `bookingAmountWithGst`, `totalAmount`) over conversions |
| Cohort conversion % | of leads **created** in period, how many are WON today |
| Same-day requirement | `date(pickupDateTime) = date(createdAt)`; conversion = subset that is WON |
| Follow-up pool | leads returned by the 4 `getFollowupLeadList` endpoints (stage = endpoint) |
| Direct vs follow-up win | `date(changeStatusDate) = date(createdAt)` → direct; else follow-up win |
| Overdue follow-up | `nextFollowupDate` < today, lead still open |
| Untouched lead | open > 24h, `changeStatusDate` never moved |
| Missing requirement date | open > 24h, `pickupDateTime` null |
| Auto-closed | LOST where `pickupDateTime` < `changeStatusDate` (requirement date had crossed) |
| Targets | per agent: daily ₹12,000 / weekly ₹72,000 / biweekly ₹1,44,000 / monthly ₹2,88,000 (defaults; overridable per agent per month in DB) |
| Team targets | explicit override (reflects on-duty strength after week-offs) or Σ agent targets |
| Pace % | elapsed working days ÷ total working days in period; projection = actual ÷ pace |
| Conversion speed | days from `createdAt` → `changeStatusDate` bucketed: 0 / 1–2 / 3–7 / 8+ |

---

## 7. WhatsApp / call data-capture automation (next stage roadmap)

**Goal:** phone number, pickup date, and package name extracted from WhatsApp chats (later: call recordings) and auto-filled into the CRM — with the dedicated data person reviewing, not typing.

### Phase 0 — discipline bridge (this week, no code)

- The dedicated person keeps filling data, but the dashboard's **"No requirement date"** alert becomes their daily worklist. Every flagged lead = a chat to check.
- Agents told: leads missing requirement date after 24h are visible to management by name.

### Phase 1 — WhatsApp automation (recommended architecture)

1. **WhatsApp Business API** via a BSP (Interakt, WATI, AiSensy, Gupshup — any with inbound webhooks). Customer messages to your business number arrive as JSON webhooks.
2. **Parser service** (small, standalone; we can build this):
   - Normalize sender phone → 10-digit.
   - Extract pickup date — LLM-based parsing handles "tomorrow", "next Saturday", "15 oct", "15/10", Hinglish mixes.
   - Match package name — fuzzy match against the CRM category/package catalog ("golden horizon dinner" → *Golden Horizon Dinner Party*).
   - Confidence score per field.
3. **Routing by confidence:**
   - High confidence → call `upsertLeadDetails` (§5, P1) directly.
   - Low confidence → **review queue** (simple web UI): the dedicated person sees [chat excerpt | extracted phone/date/package], edits if needed, one tap → pushed to CRM. Their job becomes verification, not data entry.
4. Every auto-fill is logged with source = `WHATSAPP_AUTO` so the dashboard can report **automation fill-rate** and you can audit.

### Phase 2 — call leads

Your calls arrive via a telephony/IVR provider (Exotel/Knowlarity/Ozonetel class). Providers offer call recordings per agent number. Pipeline: recording → speech-to-text → same parser → proposed pickup date/package → same review queue → CRM.

### Why this order

WhatsApp first: messages are already text (no transcription errors), volume is high, and your dedicated person already reads these chats — the review queue matches their current workflow exactly.

---

## 8. Developer FAQ

**Q: Do I need to learn React/TypeScript?**
No. Under Option A you never touch the dashboard codebase. Your only change is a menu link (and later, the P0/P1 CRM changes, which are plain Java + SQL).

**Q: Do we need to migrate or sync data?**
No. The dashboard reads live through your API. Its DB holds only target settings.

**Q: What if the CRM API response shapes change?**
Tell us the new field names; mapping is isolated in one adapter module on our side. Version your API if possible.

**Q: Can the dashboard write to the CRM?**
Currently: no, by design. The automation phase introduces exactly one write endpoint (`upsertLeadDetails`), fully specified above, with idempotency and audit logging.

**Q: What breaks if the CRM is down?**
Only the dashboard's live data. The CRM itself is unaffected in all scenarios.

**Q: Where do users log in?**
On the dashboard URL with their existing CRM credentials. Role-based visibility (executive vs team leader vs admin) is enforced server-side using the same role fields your API returns.

---

## 9. Summary checklist for the developer

| # | Task | Effort | Blocks |
|---|---|---|---|
| 1 | Add "Sales Command" menu link in CRM sidebar (Option A) | ~1 hour | Nothing |
| 2 | `lost_reason` + `lost_remark` columns, mandatory dispose dropdown, return in APIs (P0) | ~1 day | Real disposal reasons |
| 3 | Hard-gate `pickupDateTime` before WON (P0) | ~½ day | Accountability fix |
| 4 | Read-only service account (P1) | ~1 hour | Security hygiene |
| 5 | `upsertLeadDetails` endpoint (P1) | ~1 day | WhatsApp automation |
| 6 | CORS whitelist (P2) | 15 min | Only if browser-direct calls ever needed |

Everything else is already built and running.
