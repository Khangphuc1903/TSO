# Code Review Comparison – Lab 08 (Human vs. AI)

- **Reviewer team:** Sang (using `lab02` + `skynet` teammate branches)
- **Reviewed PRs / Commits:**
  1. `skynet/tuan_lab` (`85cc340` – `feat: scaffold ClubHub workspaces and Event CRUD (Lab 02)`)
  2. `skynet/Huy_Lab2` (`f939751` – `Complete Lab 02 validation, integration tests, and presentation notes`)
- **AI Reviewer used:** `code-reviewer` subagent prompt (`lab02/.claude/agents/code-reviewer.md`)

---

## Summary Numbers

| Metric | Human Review | AI Review (`code-reviewer`) |
|--------|--------------|-----------------------------|
| **Time spent** | 20 min | 3 min (plus 7 min human verification) |
| **Total comments** | 6 | 7 |
| **Valid findings** | 5 (83%) | 5 (71%) |
| **False positives / Noise** | 1 (17%) | 2 (29%) |
| **High-severity findings** | 2 | 1 |
| **Medium-severity findings** | 2 | 3 |
| **Low-severity findings** | 1 | 1 |
| **Unique catches (missed by other)** | 2 (PRD / test-isolation) | 2 (missing `Date.parse` check, `req.params.id` array type) |

---

## Detailed Findings & Author-Team Triage

| # | Reviewer | Category | Location | Finding | Valid? | Severity |
|---|----------|----------|----------|---------|--------|----------|
| 1 | Human + AI | `[correctness]` | `tuan_lab: server/src/schemas/event.schema.ts:10-13` | `date` schema only checks `.min(1, "Date is required")` without validating `Date.parse(val)`. Passing `"not-a-date"` passes Zod and causes Prisma `new Date("not-a-date")` to throw HTTP 500. | **Valid** | **High** |
| 2 | Human | `[tests]` | `Huy_Lab2: server/test/tasks-api.test.ts:18-95` | Entire CRUD + validation + 404 suite is inside one 80-line `test(...)` block. An early failure hides whether later `PUT`/`DELETE`/`404` cases pass. Suggest splitting into independent `it(...)` cases. | **Valid** | **Medium** |
| 3 | AI | `[correctness]` | `tuan_lab: server/src/routes/events.route.ts:13-20` | `parseId(rawId: string \| string[] \| undefined)` passes `string[]` directly to `z.coerce.number()`, which produces `NaN` → `400` (safe at runtime, but `String(rawId)` or explicit `typeof rawId !== 'string'` is clearer). | **False positive / Low** | **Low** |
| 4 | Human + AI | `[correctness]` | `Huy_Lab2: client/src/team-board.tsx:108-111` | `assignee` input has no client-side `maxLength` or trim feedback, whereas `title` enforces `1–80` chars. | **Valid** | **Low** |
| 5 | Human | `[api-design]` | `tuan_lab: server/src/routes/events.route.ts:89` | `DELETE /api/events/:id` returns `204 No Content`, whereas `lab02` PRD/conventions expect `{ deleted: true, id }` (200) or documented 204. | **Valid (PRD alignment)** | **Medium** |
| 6 | AI | `[security]` | `tuan_lab: server/src/app.ts` | "No authentication middleware on `PUT`/`DELETE`." | **False positive (for Lab 02 scope)** | — |
| 7 | Human | `[readability]` | `Huy_Lab2: client/src/team-board.tsx:41` | `titleLength` check duplicates server-side trim/length rules without sharing a constant. | **False positive (minor style)** | — |

---

## Concrete Examples

### 1. Where Human Caught What AI Missed (`[tests]` – Monolithic Test)
- **File:** `Huy_Lab2: server/test/tasks-api.test.ts:18-95`
- **Human comment:** "`task API validates and persists the full CRUD lifecycle` puts 10+ assertions (empty list, invalid POST, malformed JSON, POST, GET, PUT, DELETE, 404) in one test. If `PUT` fails, `DELETE` and `404` never execute. Split into separate `test()` blocks."
- **Why AI missed it:** The AI saw all required assertions were present and marked test coverage complete, missing the maintainability/isolation issue.

### 2. Where AI Caught What Human Missed (`[correctness]` – Unvalidated `date` String)
- **File:** `tuan_lab: server/src/schemas/event.schema.ts:10-13`
- **AI comment:** "`[correctness]` `eventBodySchema.date` only checks `.min(1)` and never verifies `!Number.isNaN(Date.parse(val))`. An invalid date string reaches Prisma and triggers a `500` error. Suggest adding `.refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid date')`."
- **Why it mattered:** Confirmed valid **High** severity — a malformed date string crashes the endpoint instead of returning `400`.

### 3. Where AI Produced a False Positive (`[security]` – Missing Auth in Lab 02 MVP)
- **File:** `tuan_lab: server/src/app.ts`
- **AI comment:** Flagged missing authentication on `PUT`/`DELETE` even though Lab 02 PRD explicitly marks user accounts/auth out of scope.

---

## Part C – Heuristics for Trusting AI Review (Derived from Our Data)

1. **Always verify AI findings against PRD scope:** AI flagged missing auth as a bug (1 of 2 false positives) because it didn't respect MVP boundaries. Check `docs/PRD.md` before accepting scope-expanding comments.
2. **Trust AI on input-validation edge cases and type coercion:** AI reliably caught the missing `Date.parse` check on `eventBodySchema.date` (High severity) in seconds.
3. **Do not rely on AI for test architecture or isolation quality:** AI checked that test assertions *existed*, not that tests were isolated; humans had to catch the monolithic 80-line test in `tasks-api.test.ts`.
4. **Require file:line + reproduction reasoning:** Both valid AI findings named exact lines and failure modes (`500` on invalid `Date`); generic AI suggestions without a concrete failure path were noise.
