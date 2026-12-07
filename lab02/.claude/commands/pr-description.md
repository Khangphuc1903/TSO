---
description: Generate a structured PR description from git diff main...HEAD matching .github/pull_request_template.md
argument-hint: [optional User Story ID, e.g. US-07]
---
Generate a Pull Request description for the current branch:

1. Run `git status` and `git diff main...HEAD --stat` (or `git diff HEAD~1...HEAD --stat` if `main` is not the base) and inspect the diff.
2. Read `.github/pull_request_template.md` and `docs/PRD.md` for context on `$ARGUMENTS` (if provided).
3. Output a ready-to-paste Markdown PR description following `.github/pull_request_template.md`:
   - Fill in **Summary** (including User Story ID and which Lab 05 automation was used).
   - Fill in **Changes** grouped by Backend, Frontend, Tests, and Docs / Config.
   - Fill in **Acceptance Criteria Verification** based on observed code and tests.
   - Include **Automated Checks** and **Diff-Reading Checklist**.
4. Do NOT edit any files or run `git commit` / `git push`. Output the PR description only.
