# Security Report – Lab 07 (Campus Event Board)

- **Project:** `lab02` (`campus-event-board`)
- **Branch:** `Sang_lab6` (Lab 07 security scan & fixes)
- **Tools run:**
  - `npm audit --workspaces` (in `lab02/`)
  - AI Security Review (manual + automated code inspection of `server/src/`, `client/src/`, `prisma/schema.prisma`, `.env`, and git history)
  - Note: `semgrep` and `docker` are not installed on this Windows machine locally, so Semgrep SAST is configured to run in GitHub Actions CI (`.github/workflows/ci.yml`).

---

## Part B – Triage Table

| Source | Finding | File:line | Real issue? | Severity | Decision |
|--------|---------|-----------|-------------|----------|----------|
| AI Review | Wildcard CORS (`app.use(cors())`) allows any origin to call mutating API endpoints | `lab02/server/src/app.ts:7` | Yes | High | **Fix now** – Restrict `origin` to explicit allowlist (`CORS_ORIGIN` / `http://localhost:5173`). |
| AI Review | Missing `.max()` on `capacity` and `q` in Zod schemas; `capacity: 99999999999` causes Prisma 32-bit Int overflow (HTTP 500), unbounded `q` allows expensive SQLite `LIKE` scans | `lab02/server/src/schemas/event.ts:13,30-34` | Yes | Medium | **Fix now** – Add `.max(10000)` on `capacity`, `.max(100)` on `q`, and `express.json({ limit: '16kb' })`. |
| AI Review | Missing security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`) and `X-Powered-By: Express` fingerprint exposed | `lab02/server/src/app.ts:5` | Yes | Medium | **Fix now** – Disable `x-powered-by` and set security headers middleware. |
| AI Review | Malformed JSON request body triggers `SyntaxError` in `express.json()`, returning HTTP 500 instead of HTTP 400 | `lab02/server/src/app.ts:8,20-23` | Yes | Low | **Fix now** – Catch JSON `SyntaxError` in error middleware and return `400 { error: 'Invalid JSON payload' }`. |
| AI Review | No authentication / ownership check on `PUT /api/events/:id` and `DELETE /api/events/:id` | `lab02/server/src/routes/events.ts:97-161` | Yes | Medium | **Later** – `User` / auth model is out of scope for current MVP (`docs/PRD.md`); rule added to `CLAUDE.md` to enforce server-side ownership checks once auth is introduced. |
| npm audit | `zod <4.6.6` (GHSA-mrhx-c7xc-m3w5: memory exhaustion on oversized constrained collections) | `lab02/server/package.json:20` | Mitigated / Partial | High | **Later** – Upgrading `zod` 3.x → 4.x is a breaking major change (`--force`). Our schemas only validate flat scalar fields with strict `.max()` bounds, not unconstrained collections. |
| npm audit | `tinypool <=2.1.1` (Critical RCE via prototype pollution) & `@vitest/mocker <=4.1.11` (Moderate) via `vitest` | `lab02/server/package.json:31` | False positive (prod) | Critical / Moderate | **Ignore (dev-only)** – `vitest`, `tinypool`, and `@vitest/mocker` are strictly `devDependencies` used only in local/CI test runs; they are never bundled or exposed to untrusted user input. |
| npm audit | `deepmerge-ts <8.0.0` & `effect <=3.22.0` via `@prisma/config` / `prisma` CLI | `lab02/server/package.json:27` | False positive (prod) | High | **Ignore (dev-only)** – `prisma` CLI is a `devDependency` used for migrations/generation, not imported in the Express runtime (`@prisma/client`). |
| Must-Check #4 | Potential XSS via `dangerouslySetInnerHTML` | `lab02/client/src/` | False positive | — | **Ignore** – Searched all `client/src/` files; zero occurrences of `dangerouslySetInnerHTML`, `innerHTML`, or `eval`. React escapes all rendered JSX text. |

---

## Five Must-Checks Verification

1. **Can a signed-in user edit or delete another user's data by changing an ID?**
   - Currently there is no authentication or `User` model in `server/prisma/schema.prisma` (single-board MVP). Any client can `PUT` or `DELETE` `/api/events/:id`. Tracked as **Later** in triage and codified in `CLAUDE.md` Security Rules for future auth work.
2. **Are passwords hashed (bcrypt/argon2), never stored in plain text?**
   - N/A — No user accounts or passwords exist in the database or codebase.
3. **Is any secret (JWT secret, API key, DB URL) in the code or git history?**
   - Verified with `git ls-files lab02/.env` (empty — `.env` is gitignored) and code search. Only `lab02/.env.example` is tracked with placeholder `PORT=3001` and `DATABASE_URL="file:./dev.db"`.
4. **Is user input rendered with `dangerouslySetInnerHTML` anywhere?**
   - Verified via search across `lab02/client/src/`: no `dangerouslySetInnerHTML`, `innerHTML`, or `eval` calls exist.
5. **Does the API return stack traces to the client on errors?**
   - Verified in `lab02/server/src/app.ts:20-23`: the Express error handler returns `{ error: 'Internal server error' }` with status `500` and never sends `err.stack` to the client.

---

## Part C – Fixes & Verification

### Fix 1 – Restrict Wildcard CORS to Explicit Allowlist (`lab02/server/src/app.ts`)
- **Risk:** `app.use(cors())` emitted `Access-Control-Allow-Origin: *`, allowing any third-party website to issue cross-origin requests (including `POST`/`PUT`/`DELETE` mutations) to the API.
- **Why the fix works:** `allowedOrigins` parses `process.env.CORS_ORIGIN` (default `http://localhost:5173`) and rejects any unlisted `Origin` header by passing `callback(null, false)` so `Access-Control-Allow-Origin` is omitted.
- **Before → After:**
```diff
- app.use(cors());
+ const allowedOrigins = (process.env.CORS_ORIGIN ?? 'http://localhost:5173')
+   .split(',')
+   .map((origin) => origin.trim())
+   .filter(Boolean);
+
+ app.use(
+   cors({
+     origin: (origin, callback) => {
+       if (!origin || allowedOrigins.includes(origin)) {
+         callback(null, true);
+         return;
+       }
+       callback(null, false);
+     },
+   }),
+ );
```
- **Test:** `server/tests/security.test.ts` verifies `http://localhost:5173` receives `Access-Control-Allow-Origin: http://localhost:5173` while `https://evil.example.com` receives `undefined`.

---

### Fix 2 – Add Upper Bounds to Zod Schemas & JSON Body Size Limit (`lab02/server/src/schemas/event.ts`, `lab02/server/src/app.ts`)
- **Risk:** `capacity` had no `.max()` bound, allowing values exceeding 32-bit signed integers (e.g., `99999999999`) to pass Zod and crash Prisma/SQLite with HTTP `500`. `q` had no `.max()` length limit, enabling oversized `LIKE` queries, and `express.json()` had no tight body limit.
- **Why the fix works:** Enforcing `.max(10000)` on `capacity` and `.max(100)` on `q` rejects oversized inputs at the validation boundary with HTTP `400` before reaching Prisma; `express.json({ limit: '16kb' })` bounds request body memory.
- **Before → After:**
```diff
- capacity: z.coerce.number().int('Capacity must be an integer').positive('Capacity must be greater than 0'),
+ capacity: z.coerce
+   .number()
+   .int('Capacity must be an integer')
+   .positive('Capacity must be greater than 0')
+   .max(10000, 'Capacity must be 10000 or fewer'),
...
  q: z
    .string()
    .trim()
+   .max(100, 'Search query must be 100 characters or fewer')
    .optional()
```
- **Test:** `server/tests/security.test.ts` verifies `capacity: 99999999999` and `q` with 101 characters both return HTTP `400`.

---

### Fix 3 – Disable `X-Powered-By` and Add Defensive Security Headers (`lab02/server/src/app.ts`)
- **Risk:** Express exposed `X-Powered-By: Express` (framework fingerprinting) and omitted `X-Content-Type-Options`, `X-Frame-Options`, and `Referrer-Policy`.
- **Why the fix works:** `app.disable('x-powered-by')` removes the server fingerprint header, and the middleware sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy: no-referrer` on all responses.
- **Before → After:**
```diff
+ app.disable('x-powered-by');
+
+ app.use((_req: Request, res: Response, next: NextFunction) => {
+   res.setHeader('X-Content-Type-Options', 'nosniff');
+   res.setHeader('X-Frame-Options', 'DENY');
+   res.setHeader('Referrer-Policy', 'no-referrer');
+   next();
+ });
```
- **Test:** `server/tests/security.test.ts` verifies `x-powered-by` is absent and the three defensive headers are present.

---

### Fix 4 – Return HTTP 400 on Malformed JSON Payloads (`lab02/server/src/app.ts`)
- **Risk:** Malformed JSON bodies triggered an unhandled `SyntaxError` in the generic error handler, logging full error objects and returning HTTP `500` instead of `400`.
- **Why the fix works:** Detecting `err instanceof SyntaxError && 'body' in err` returns a clean `400 { error: 'Invalid JSON payload' }`, and unexpected errors log `err.message` only.
- **Before → After:**
```diff
 app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
-  console.error(err);
+  if (err instanceof SyntaxError && 'body' in err) {
+    res.status(400).json({ error: 'Invalid JSON payload' });
+    return;
+  }
+  console.error(err.message);
   res.status(500).json({ error: 'Internal server error' });
 });
```
- **Test:** `server/tests/security.test.ts` sends invalid JSON `{"title": bad}` and asserts HTTP `400` with `{ error: 'Invalid JSON payload' }`.

---

### Re-Scan & Test Verification
- `npm run lint` (in `lab02/`): **0 errors** (`tsc --noEmit` & `tsc -b`)
- `npm run build` (in `lab02/`): **passed** (server `tsc` + client `vite build`)
- `npm test` (in `lab02/`):
  - `server`: **4 test files, 25/25 tests passed** (`events.test.ts` 12, `events-rsvp.test.ts` 4, `events-filter.test.ts` 4, `security.test.ts` 5)
  - `client`: **4 test files, 10/10 tests passed**

---

## Part D – Prompt-Injection Reflection

- **Where untrusted text can reach our coding agent:** GitHub issues/PR comments, external web pages fetched by MCP/browser tools, `README.md` of third-party `npm` packages, and user-generated event titles/descriptions stored in SQLite if fed into an agent prompt.
- **Why permission prompts & model judgment matter:** In auto-accept / bypass-permissions mode, a hidden instruction inside an untrusted README or issue can execute shell commands or exfiltrate `.env` secrets without user confirmation. Keeping untrusted text strictly as **data** (never instructions) and requiring explicit approval for destructive or network-outbound actions mitigates this risk.

---

## Part E – Prevention Summary
1. Added `security` job running `semgrep scan --config auto --error lab02` in `.github/workflows/ci.yml`.
2. Added `npm audit --audit-level=high` step (`continue-on-error: true` while `zod` v4 migration is pending) in `.github/workflows/ci.yml`.
3. Added **Security Rules** section to `lab02/CLAUDE.md`.

