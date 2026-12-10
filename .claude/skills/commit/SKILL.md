---
name: commit
description: Commit current changes in WorkshopHub with a conventional commit message prefixed by a JIRA key (e.g. WH-2). Refuses on main, confirms the message with the user, and never pushes.
---

# Commit

Create a single commit for the current working tree changes. Follow these steps in order. Do not skip the confirmation step.

## 1. Check the branch

Run `git branch --show-current`.

- If the branch is `main`, **stop and refuse**. Tell the user to create a branch first (names must match `wh-<string>-<string>`, enforced by `.husky/pre-commit`). Do not commit, and do not create a branch on their behalf.

## 2. Show state

Run these and present the results to the user:

- `git status`
- `git diff --stat` and `git diff --cached --stat` (a short summary, not the full diff)

If there is nothing to commit, say so and stop.

Read the full diff yourself (`git diff`, `git diff --cached`) only as needed to write an accurate message.

## 3. Find the JIRA key

The key looks like `WH-<number>` (e.g. `WH-2`).

- Run `git branch` and look in the current branch name (and, if helpful, recent `git log --oneline` messages) for a key. Branch names are lowercase (e.g. `wh-2-registration`), so normalise to uppercase `WH-2`.
- If no number can be found (e.g. branch is `wh-dev-ai`), **ask the user** for the JIRA number. Do not guess or invent one.

## 4. Suggest a message and confirm

Draft a conventional commit message:

```
WH-<n> <type>(<optional scope>): <imperative summary, <= 72 chars>

<optional body: what and why, wrapped at ~72 cols>
```

- `type` is one of `feat`, `fix`, `docs`, `style`, `refactor`, `test`, `chore`, `build`, `ci`, `perf`.
- Example: `WH-2 feat(api): add employee session registration`
- If the session's instructions specify attribution lines for commits, append them to the body.

Show the proposed message and the list of files to be staged. **Wait for the user to approve or edit** before continuing.

## 5. Stage

- Stage only files relevant to the change, by explicit path (`git add <path> ...`). Avoid `git add -A` / `git add .`.
- If the user already staged files, respect that and only add what is clearly part of the same change.
- **Never stage or commit secrets**: `.env`, `api/.env`, `*.pem`, `*.key`, credentials files, tokens, `.claude/settings.local.json`, or SQLite database files (`*.db`). If any such file is modified, leave it out and warn the user. If a secret appears inside the diff of an otherwise-fine file, stop and ask.

## 6. Commit

Run `git commit` with the approved message (use a heredoc or multiple `-m` flags so formatting is preserved).

- **Never use `--no-verify`** (or `-n`), and never bypass hooks in any other way. The pre-commit hook checks the branch name and runs REASONS lint on `spdd/prompt/*.md`.
- If a hook fails, show the output, fix the underlying problem if it is within scope (or ask the user), re-stage, and create a **new** commit attempt. Do not use `--amend` unless the user asks.

## 7. Stop

Run `git status` / `git log -1 --stat` to show the result, then **stop**. Do not run `git push`, open a PR, or take any further action. The pre-push hook (tests, lint, format-check, Trivy) is the user's to trigger.
