---
description: Run lint and test suite, fix failures in source code (never in tests), repeat up to 3 times
argument-hint: [optional test file or workspace filter]
---
Run `npm test $ARGUMENTS` from the `lab02/` root (if `$ARGUMENTS` is empty, run `npm run lint && npm test`).

If all checks pass, reply with a one-line summary (counts of passing test files and tests) and stop.

If any test or type-check fails:
1. Summarise each failure in one line (`test/file name -> reason`).
2. Fix ONLY the SOURCE code (`server/src/**` or `client/src/**` excluding `*.test.*`).
   - Do NOT edit files under `server/tests/`, `e2e/`, or any `*.test.ts(x)` file.
   - Do NOT weaken assertions, skip tests, or edit `.env`.
   - If you believe a test is wrong or a requirement is ambiguous, stop and explain why instead of editing the test.
3. Re-run `npm test $ARGUMENTS`. Repeat at most 3 times.

Finish with:
- A table of failures and fixes (`Failure | Root Cause | File Changed | Fix`)
- The exact list of files you modified
- Anything you could not fix (if any)
