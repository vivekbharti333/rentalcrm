# RYW Sales Command — Seamless Auto-Login Integration Guide (Option B)

**For:** RomeYourWay CRM developer (Java Spring Boot + Angular)
**Goal:** A logged-in CRM user clicks one button inside the CRM → the Sales Command dashboard opens in a new tab, **already signed in as that user**, with the correct role and permissions. No second login screen, no shared password.
**Effort:** ~half a day. One new endpoint in the CRM backend, one menu item in Angular.
**Prerequisite on CRM data:** the lost-reason fields (`lostReason`, `lostRemark`) are already added to the lead payload — the dashboard consumes them as-is (see Part D).

---

## 1. How it works (30-second version)

```
CRM user clicks "Sales Command" in the CRM menu
        │
        ▼
Angular calls CRM backend:  POST /rentalcrm/api/dashboard/sso-link
        │                   (with the user's normal CRM JWT in the Authorization header)
        ▼
CRM backend calls the DASHBOARD server-to-server:
        POST {dashboard}/api/trpc/crm.handoff
        body: the user's JWT + profile fields
        ▼
Dashboard verifies the JWT LIVE against the CRM
        (calls CRM getUserDetails with role-scoped payload —
         the CRM itself rejects a wrong role, so the role is proven)
        ▼
Dashboard returns a single-use code, valid for 60 seconds
        ▼
CRM backend returns:  { "redirectUrl": "https://{dashboard}/handoff?code=…" }
        ▼
Angular opens that URL in a new tab → the dashboard exchanges the code
for a session and lands the user on their dashboard
```

**Why it is safe:**

- A **shared secret** (`HANDOFF_SECRET`) gates the handoff endpoint — only your CRM backend knows it, so nobody else can request codes, even if they craft a fake CRM token.
- The CRM JWT travels **server-to-server only**. It never appears in a browser URL, in Angular code, or in localStorage.
- The browser only ever sees the **one-time code**, which expires in 60 seconds and is deleted the moment it is used (it cannot be replayed).
- The dashboard does not trust the profile blindly: it makes a **live call back to the CRM** with the token. If the claimed role does not match the user's real role in the CRM database, the CRM rejects the call and no code is issued.
- The dashboard session then expires together with the CRM token (11 hours), so access follows CRM access.

> ⚠️ **Important note for the CRM team (found during integration testing):** the CRM currently **accepts JWTs without verifying their signature** — a hand-crafted token with any `loginId` gets a valid response from `getUserDetails`. That endpoint also returns **bcrypt password hashes** in its user list. Please ask your developer to (a) enable signature verification in the JWT filter and (b) strip `password`/`salt` from API responses. This does not block the integration (the shared secret covers the dashboard side), but it should be fixed for the CRM's own security.

---

## 2. What is already built on the dashboard side (nothing for you to do)

The dashboard server already exposes two endpoints used by this flow. You only need to call the first one.

### 2.1 Handoff endpoint (called by the CRM backend)

```
POST  https://{dashboard-host}/api/trpc/crm.handoff
Content-Type: application/json
```

Request body — note the outer `"json"` wrapper, this is required:

```json
{
  "json": {
    "secret": "the-shared-HANDOFF_SECRET",
    "jwt": "eyJhbGciOiJIUzUxMiJ9…",
    "profile": {
      "loginId": "1234567890",
      "name": "Arshad",
      "pseudoName": "Arshad",
      "roleType": "SUPERADMIN",
      "adminId": "",
      "teamleaderId": "",
      "superadminId": "1234567890"
    }
  }
}
```

Field rules:

| Field | Source | Notes |
|---|---|---|
| `secret` | The shared `HANDOFF_SECRET` value (see Step 1 below) | Server-to-server only — never ship it to Angular |
| `jwt` | The `Authorization: Bearer …` token from the incoming CRM request | Must be the raw token string, no `Bearer ` prefix |
| `loginId`, `name`, `pseudoName`, `roleType` | From the logged-in user's record (same values `doLogin` returns) | `roleType` must be the **exact** CRM string, e.g. `TEAM LEADER` with a space |
| `adminId`, `teamleaderId`, `superadminId` | Same as `doLogin` response | Send empty string `""` when the user has none — never omit, never null |

Success response (HTTP 200):

```json
{ "result": { "data": { "json": { "code": "9f1c…" } } } }
```

Error responses (HTTP 200 envelope or 4xx — always check for `error`):

```json
{ "error": { "json": { "message": "CRM token expired — please sign in to the CRM again" } } }
{ "error": { "json": { "message": "Token/profile mismatch" } } }
{ "error": { "json": { "message": "CRM handoff validation failed" } } }
```

| Message | Meaning | What the CRM should do |
|---|---|---|
| `Invalid handoff secret` | Wrong or missing `secret` field | Fix the shared secret in CRM config |
| `Handoff is not configured…` | Dashboard deployed without `HANDOFF_SECRET` | Set it on the dashboard host (Step 1) |
| `CRM token expired` | The CRM JWT has passed its 12h expiry | Force the user to re-login to the CRM |
| `Token/profile mismatch` | JWT `sub` ≠ `profile.loginId` | Bug in the handoff call — fix the payload |
| `Malformed CRM token` | Not a decodable JWT | Bug — you are not sending the raw token |
| `CRM handoff validation failed` | The live CRM check rejected the request (claimed role ≠ real role, or CRM unreachable) | Show "could not open dashboard, try again" |

### 2.2 Code exchange (called by the dashboard frontend itself)

`POST /api/trpc/crm.exchange` with `{"json": {"code": "…"}}` → returns the dashboard session. **Already implemented** in the dashboard's `/handoff` page — the CRM never calls this.

---

## 3. CRM backend changes (Java / Spring Boot) — step by step

### Step 1 — Add config properties (both sides)

`application.properties` (CRM):

```properties
dashboard.base-url=https://dashboard.romeyourway.work
dashboard.handoff-secret=<generate-a-long-random-string>
```

Dashboard host environment (same value on both sides):

```bash
HANDOFF_SECRET=<generate-a-long-random-string>
```

Generate one with `openssl rand -hex 24`. **If `HANDOFF_SECRET` is not set on the dashboard, the handoff endpoint stays disabled** (it fails closed) — so this step is mandatory. Use the real dashboard URL where it is hosted.

### Step 2 — Add the SSO-link endpoint

One controller, ~40 lines. It runs behind your existing JWT filter, so `Authorization` is already validated before this code runs.

```java
@RestController
@RequestMapping("/api/dashboard")
public class DashboardSsoController {

    @Value("${dashboard.base-url}")
    private String dashboardBaseUrl;

    @Value("${dashboard.handoff-secret}")
    private String handoffSecret;

    private final RestTemplate restTemplate = new RestTemplate();

    @PostMapping("/sso-link")
    public Map<String, Object> ssoLink(
            @RequestHeader("Authorization") String authHeader,
            HttpServletRequest request) {

        // 1. The raw CRM JWT of the user who clicked the button
        String jwt = authHeader.replace("Bearer ", "").trim();

        // 2. Load the logged-in user's profile from your security context / DB
        //    (same fields your doLogin response already builds)
        LoggedInUser u = CurrentUser.from(request);   // <- your existing mechanism

        // 3. Build the handoff payload
        Map<String, Object> profile = Map.of(
                "loginId",      u.getLoginId(),
                "name",         u.getName(),
                "pseudoName",   u.getPseudoName(),
                "roleType",     u.getRoleType(),          // exact CRM string, e.g. "TEAM LEADER"
                "adminId",      Objects.toString(u.getAdminId(), ""),
                "teamleaderId", Objects.toString(u.getTeamleaderId(), ""),
                "superadminId", Objects.toString(u.getSuperadminId(), "")
        );
        Map<String, Object> body = Map.of("json",
                Map.of("secret", handoffSecret, "jwt", jwt, "profile", profile));

        // 4. Server-to-server call to the dashboard
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        ResponseEntity<Map> resp = restTemplate.postForEntity(
                dashboardBaseUrl + "/api/trpc/crm.handoff",
                new HttpEntity<>(body, headers),
                Map.class);

        // 5. Extract the one-time code and build the redirect URL
        Map data   = (Map) ((Map) resp.getBody().get("result")).get("data");
        String code = (String) ((Map) data.get("json")).get("code");

        Map<String, Object> payload = Map.of(
                "redirectUrl", dashboardBaseUrl + "/handoff?code=" + code);
        return Map.of("responseCode", 200, "payload", payload);   // match your envelope style
    }
}
```

Notes for your codebase:

- Replace `CurrentUser.from(request)` with whatever you already use after JWT validation (the same place `doLogin` profile data comes from). **Do not** accept the profile fields from the Angular request body — always take them from the server-side session/DB, otherwise a user could claim someone else's role.
- Keep your existing response envelope (`responseCode`/`payload`) so Angular handles it like every other CRM call.
- If `restTemplate.postForEntity` throws or the response contains an `error` node, return `responseCode 500` with a friendly message — the user simply retries.

### Step 3 — That's it for the backend

No database change, no new table, no user sync, no password storage. The dashboard creates its session in memory and it dies with the CRM token.

---

## 4. CRM frontend changes (Angular) — step by step

### Step 1 — Add the menu item

Wherever your main nav/sidebar is rendered, add one item, visible to all four roles (`SUPERADMIN`, `ADMIN`, `TEAM LEADER`, `SALE EXECUTIVE`):

```html
<a class="nav-item" (click)="openSalesCommand()">
  📊 Sales Command
</a>
```

### Step 2 — Add the handler

```typescript
openSalesCommand() {
  this.http.post<any>('/rentalcrm/api/dashboard/sso-link', {}).subscribe({
    next: (res) => {
      const url = res?.payload?.redirectUrl;
      if (url) window.open(url, '_blank');          // new tab, already logged in
      else this.toast.error('Could not open dashboard — please try again');
    },
    error: () => this.toast.error('Could not open dashboard — please re-login and try again'),
  });
}
```

Your existing HTTP interceptor already attaches the JWT — nothing else to wire.

### Step 3 — Route guard note

No Angular route is added. The dashboard is a separate app at its own URL; the CRM just opens it.

---

## 5. Lost-reason fields — contract the dashboard now expects

You mentioned the lost reasons are being added — the dashboard already reads them. No extra work needed beyond returning them in the lead payloads.

### Field contract

Every lead object returned by `getAllLeadList`, `getLeadListByStatus`, `getWonLeadList`, and the follow-up list endpoints should now include:

| Field | Type | Content |
|---|---|---|
| `lostReason` | string \| null | The dropdown value chosen when the lead is marked LOST, e.g. `"Price too high"`, `"Customer not reachable"`, `"Booked with competitor"` |
| `lostRemark` | string \| null | The free-text remark entered at disposal |

`null` (or absent) for any lead that is not lost — the dashboard handles both.

### How the dashboard uses them

- **Lead Explorer** — the disposal column shows the real reason + remark instead of a derived label.
- **Lost Analysis panel** (dashboard + agent pages) — lost leads group by the real `lostReason`, with counts and ₹ value per reason.
- If a lead has no `lostReason` (old data before the field existed), the dashboard falls back to its derived classes (`Same-day decline`, `Died during follow-up`, etc.), so **no backfill is required** — old leads still display sensibly.

---

## 6. Testing checklist

Do these in order after deploying both sides:

1. **Handoff endpoint smoke test** (from the CRM server, with any valid CRM token):

```bash
curl -s -X POST "https://{dashboard-host}/api/trpc/crm.handoff" \
  -H "Content-Type: application/json" \
  -d '{"json":{"secret":"<HANDOFF_SECRET>","jwt":"<VALID_CRM_JWT>","profile":{"loginId":"1234567890","name":"Arshad","pseudoName":"Arshad","roleType":"SUPERADMIN","adminId":"","teamleaderId":"","superadminId":"1234567890"}}}'
```

Expected: `…"code":"…"…`

2. **Negative test — wrong secret:** same call with a wrong `secret` → must return `Invalid handoff secret`. This proves outsiders cannot mint codes.
3. **Negative test — wrong role for the token:** same call but `"roleType": "SALE EXECUTIVE"` on the superadmin token → must return `CRM handoff validation failed`. This proves the role check is live.
4. **Negative test — expired/fake token:** edit one character of the JWT → must return an error, never a code.
5. **End-to-end:** log in to the CRM as **superadmin** → click Sales Command → dashboard opens, team view visible. Repeat as a **TEAM LEADER** (team + individuals), as a **SALE EXECUTIVE** (own numbers only — no leaderboard, no settings).
6. **Code single-use:** open the same `/handoff?code=…` URL twice → second visit must show the "link expired" screen with a Sign-in-manually option.
7. **Lost reasons:** mark one test lead LOST with a reason → confirm it appears in the Lost Analysis panel with that exact reason text.

---

## 7. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Click does nothing / 404 on `sso-link` | Endpoint not deployed / context path wrong | Confirm the path includes `/rentalcrm` (your app context) |
| `CRM handoff validation failed` every time | Dashboard server cannot reach `https://romeyourway.work` (firewall) | Whitelist outbound HTTPS from the dashboard host |
| Works for superadmin, fails for executives | Profile `adminId`/`teamleaderId` sent as null instead of `""` | Use empty strings per the table in §2.1 |
| "Link expired" immediately | CRM server and dashboard server clocks differ by >60s, or the user opens the link much later | Sync NTP on both servers; the code TTL is intentionally short |
| Dashboard opens to the login screen | Popup blocker ate the new tab, or code already used | Allow pop-ups for the CRM domain; click again (a fresh code is issued each click) |

---

## 8. Rollback plan

Removing the integration is deleting the menu item in Angular. The dashboard keeps working standalone with its own CRM-login page (`/` → login with CRM credentials), so nothing breaks for existing users.

---

## 9. Summary of touch points

| Side | Change | Size |
|---|---|---|
| CRM backend (Spring Boot) | 1 new endpoint `POST /api/dashboard/sso-link` + 2 config properties | ~45 lines |
| CRM frontend (Angular) | 1 menu item + 1 click handler | ~15 lines |
| Dashboard | Already built — just set the `HANDOFF_SECRET` env var at deploy time | 1 env var |
| Database | None | 0 |
