# Lab 05 – Workflow Automations (`docs/automations.md`)

## Part A – Repeated Prompts Identified
Over Labs 02–04, our team repeated these 4 prompts most often:
1. *"Run `npm run lint` and `npm test`, and if anything fails, fix the source code (not the tests) and re-run."*
2. *"Review my branch diff against `docs/PRD.md` and `CLAUDE.md` before I open a PR, without editing files."*
3. *"Write a PR description from `git diff main...HEAD` that follows `.github/pull_request_template.md`."*
4. *"Start the app and verify in a real browser that creating/filtering/updating an event works in the UI."*

We automated **#1** and **#3** as custom slash commands, **#2** as a read-only subagent, and **#4** via the official Playwright MCP server.

---

## 1. Custom Slash Command: `/test-and-fix`
- **File:** `.claude/commands/test-and-fix.md`
- **Goal:** Replaces the repetitive cycle of running `npm run lint` / `npm test`, reading Vitest or TypeScript errors, fixing source files, and re-running tests up to 3 times.
- **Design:**
  - **Type:** Custom slash command (Markdown prompt with YAML frontmatter).
  - **Inputs:** Optional `$ARGUMENTS` (e.g., workspace flag or specific test file path).
  - **Outputs:** Either a one-line pass summary or a structured table (`Failure | Root Cause | File Changed | Fix`), modified file list, and remaining issues.
  - **Tools allowed:** Standard workspace read/edit/bash tools, constrained by prompt rules to only modify `server/src/**` and `client/src/**` (non-test files) and capped at 3 iterations to prevent infinite loops.
- **How to run it:**
  ```text
  /test-and-fix
  /test-and-fix --workspace=server
  ```
- **Before vs. after:**
  - *Before:* ~5–10 minutes per feature manually copying stack traces, re-prompting the agent to fix TypeScript/Zod mismatches, and remembering not to weaken tests.
  - *After:* ~1–2 minutes in a single command; consistently produces a concise failure-to-fix table and preserves test integrity.
- **Safety:**
  - **Not allowed to:** Edit files under `server/tests/`, `e2e/`, or `*.test.ts(x)`; weaken assertions or skip tests; touch `.env`; loop indefinitely.
  - **Enforced by:** Explicit negative constraints in `.claude/commands/test-and-fix.md` ("Do NOT edit files under `tests/` or `e2e/`") and a hard 3-iteration cap (`Repeat at most 3 times`).

---

## 2. Custom Slash Command: `/pr-description`
- **File:** `.claude/commands/pr-description.md`
- **Goal:** Replaces manually summarizing `git diff` into `.github/pull_request_template.md` format for every lab PR.
- **Design:**
  - **Type:** Custom slash command.
  - **Inputs:** Optional `$ARGUMENTS` (User Story ID such as `US-07`).
  - **Outputs:** Ready-to-paste Markdown PR description matching `.github/pull_request_template.md`.
  - **Tools allowed:** Read-only inspection (`git diff`, `git status`, reading `docs/PRD.md` and `.github/pull_request_template.md`).
- **How to run it:**
  ```text
  /pr-description US-07
  ```
- **Before vs. after:**
  - *Before:* ~5 minutes writing PR checklists and diff summaries by hand, often missing acceptance criteria references.
  - *After:* ~15 seconds; every PR follows the exact team template with verified AC checkboxes.
- **Safety:**
  - **Not allowed to:** Edit any repository files, stage changes, commit, or push.
  - **Enforced by:** Explicit instruction ("Do NOT edit any files or run `git commit` / `git push`").

---

## 3. Subagent: `code-reviewer`
- **File:** `.claude/agents/code-reviewer.md`
- **Goal:** Replaces ad-hoc pre-PR code review prompts and catches PRD/convention violations before opening a PR.
- **Design:**
  - **Type:** Project subagent with isolated context and restricted toolset.
  - **Inputs:** Current branch diff (`git diff main...HEAD`), `docs/PRD.md`, and `CLAUDE.md`.
  - **Outputs:** Severity-ranked findings (`[severity HIGH|MED|LOW] file:line – problem – suggested fix`) ending with `Ready for PR: yes/no`.
  - **Tools allowed:** `Read, Grep, Glob, Bash` (strictly no `Edit` or `Write` tools).
- **How to run it:**
  ```text
  Use the code-reviewer subagent on my branch.
  ```
- **Before vs. after:**
  - *Before:* ~10 minutes manually checking every route for Zod validation, `404` payloads, `try/catch` forwarding, and missing tests; easy to miss edge cases when the same context window wrote the code.
  - *After:* ~30 seconds in a fresh, unbiased context; consistently flags missing error-path tests or convention drift.
- **Safety:**
  - **Not allowed to:** Modify, create, or delete any file in the repository.
  - **Enforced by:** Tool-level allowlist (`tools: Read, Grep, Glob, Bash` — `Write`/`Edit` omitted) plus explicit prompt instruction ("Do NOT edit any file").

---

## 4. MCP Server: `playwright` (`.mcp.json`)
- **File:** `.mcp.json`
- **Goal:** Lets the agent open a real browser against `http://localhost:5173`, interact with the Campus Event Board UI, and visually verify end-to-end flows without writing a one-off script each time.
- **Design:**
  - **Type:** Project-scoped MCP server (`@playwright/mcp@latest` via `npx`).
  - **Inputs:** URLs, DOM selectors/roles, and user actions (click, fill, screenshot).
  - **Outputs:** Accessibility snapshots, console/network errors, and screenshots.
  - **Tools allowed:** Browser automation tools exposed by `@playwright/mcp`.
- **How to run it:**
  1. Ensure `.mcp.json` is committed at `lab02/.mcp.json` (or run `claude mcp add --scope project playwright -- npx @playwright/mcp@latest`).
  2. Start the dev server (`npm run dev`), then prompt:
     ```text
     Use the Playwright tools to open http://localhost:5173, create a new event, click RSVP, and verify the seat counter updates. Take a screenshot of the final state.
     ```
- **Before vs. after:**
  - *Before:* ~5–8 minutes manually starting servers, clicking through forms, and opening DevTools to check network responses.
  - *After:* ~1 minute automated browser verification with immediate DOM and network feedback.
- **Safety:**
  - **Not allowed to:** Run arbitrary third-party/untrusted MCP servers or connect to production/external sensitive accounts.
  - **Enforced by:** Using only the official `@playwright/mcp` package in project-scoped `.mcp.json` and running only against local `localhost` dev servers.

---

## Exit Ticket
**Risk of giving an agent more tools:**
Giving an agent more tools increases the **blast radius** (accidental file deletion, leaking `.env` secrets, or running destructive shell/network commands) and **context/decision overhead** (the model wastes tokens on tool definitions and is more likely to pick the wrong tool or bypass guardrails).

**How to limit it:**
Apply the **principle of least privilege** per task/subagent:
1. Restrict the `tools:` list on subagents (e.g., `code-reviewer` gets `Read, Grep, Glob, Bash` with no `Edit`/`Write`).
2. Scope MCP servers to the project (`.mcp.json`) using only official/trusted packages and local targets.
3. Add explicit negative boundaries and iteration caps in slash commands (e.g., never edit `tests/`, max 3 retries).
