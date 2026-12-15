---
description: Run all sensors (REASONS lint, branch name, no raw SQL, test, lint, format), then fix failures until everything is green
allowed-tools: Bash, Read, Edit, Write, Grep, Glob
---

# /sensor-and-fix

Run every sensor in this repo, read the failures, fix them, and re-run until all pass.
Sensors are the source of truth. Do not trust your own belief that something works.

## Step 0: Discover the sensors (do not guess)

1. Read the root `package.json`, plus `api/package.json` and `app/package.json` if they exist,
   and note the real script names for test, lint, format-check and typecheck.
2. Confirm which of these exist: `scripts/reasons-lint.sh`, `scripts/branch-name-check.sh`, `scripts/no-raw-sql.sh`.
3. If a sensor is missing, say so in the report. Do not invent a replacement.

## Step 1: Run the sensors (same ones the pre-push hook and CI run)

Run them in this order. Run all of them even if an early one fails, so you see the full picture:

1. `bash scripts/branch-name-check.sh`: branch naming (`feature/wh-*`)
2. `bash scripts/reasons-lint.sh`: REASONS canvas completeness
3. `bash scripts/no-raw-sql.sh`: blocks raw SQL calls (`$queryRaw`, `$executeRaw`, `*Unsafe`, `Prisma.sql`) in `api/src`
4. Format check (e.g. `pnpm format:check` or `pnpm prettier --check .`)
5. Lint (e.g. `pnpm lint`)
6. Typecheck, if the project has one (e.g. `pnpm typecheck` or `tsc --noEmit`)
7. Tests (e.g. `pnpm test`)

Use the script names you found in Step 0. Capture the exit code and output of each.

## Step 2: Fix failures

Fix by sensor type:

- **Format**: run the project's auto-format command (e.g. `pnpm prettier --write` on the changed files).
- **Lint**: fix the code. Zero warnings is the target. Do NOT add `eslint-disable` or suppress a rule.
  If a suppression is truly justified, stop and ask the human, and record the reason in a comment.
- **Typecheck / tests**: fix the root cause in the code. Never delete, skip or weaken a test
  or assertion to get green. If a test looks wrong, check it against the acceptance criteria in the
  REASONS Canvas (R section) and ask the human before changing it.
- **reasons-lint**: open the REASONS canvas (`spdd/prompt/*Canvas.md` or `prompt/REASONS-*.md`)
  and fill in the missing section(s) from the context already in the canvas and the Jira ACs.
  Don't make up requirements. If information is missing, ask the human.
- **no-raw-sql**: replace the raw SQL with Prisma's typed client API (`findMany`, `where`/`contains`, etc.)
  in `api/src/services/`, keeping routes free of direct Prisma calls. Never bypass the script or
  rename Prisma calls to dodge the pattern. If a raw query is truly unavoidable, stop and ask the human.
- **Branch name**: do NOT rename or push anything yourself. Tell the human the correct name and the
  command to rename it (`git branch -m <new-name>`).

Keep changes minimal. Don't refactor, add features, or touch files unrelated to the failure
(no gold plating).

## Step 3: Re-run and loop

Re-run all sensors from Step 1. Repeat Steps 2 and 3, up to 3 rounds.
If the same sensor fails the same way twice, stop and ask the human instead of trying
something different each time.

## Step 4: Report

Finish with a short table:

| Sensor | Result (pass/fail) | What was fixed |
|---|---|---|

Then say either "All sensors green. Ready for /finish-dev." or list what still fails and why.

## Rules

- Never `git push`, never `git commit --no-verify`, never edit `.husky/` or CI config to bypass a sensor.
- Never change `scripts/*.sh` sensors to make them pass.
- Sensors catch structure, not meaning. After green, briefly note anything the sensors can't judge
  (error handling, scope creep, whether the code matches the spec) for the human reviewer.
