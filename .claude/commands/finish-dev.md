---
description: Commit, push, and open a GitHub pull request against my fork (no notifications)
argument-hint: [base-branch]  (optional, defaults to the fork's default branch)
allowed-tools: Bash, Read, Grep, Glob
---

# /finish-dev

Finish the current story: verify, commit, push the branch to my fork, and open a pull request
**within my fork**. Do not send any notification (no Slack, no email, no comments elsewhere).

Base branch for the PR: `$ARGUMENTS` if given, otherwise the fork's default branch.

## Step 0: Pre-flight (stop and report if any check fails)

1. `git branch --show-current`. If the branch is `main` or `master`, STOP. Never commit or push from main.
2. `git remote -v`. Identify which remote is MY FORK (usually `origin`) and which is the upstream
   (usually `upstream`). If it's unclear, ask me. Do not guess.
3. `gh auth status`. If `gh` isn't authenticated, STOP and tell me to run `gh auth login`.
4. `git status --short`. If there are no changes AND no unpushed commits, say so and STOP.

## Step 1: Run the sensors

Run `/sensor-and-fix` (or, if it isn't available, `bash scripts/branch-name-check.sh`,
`bash scripts/reasons-lint.sh`, then the project's lint and test commands).
If anything is still red afterwards, STOP and report. Never commit over a failing sensor.

## Step 2: Commit

1. Review `git diff` and `git status`. Stage only files related to this story. Do not stage secrets,
   `.env`, build output, or unrelated edits. If unsure about a file, ask me.
2. Follow the commit skill (`.claude/skills/commit.md`) if it exists. Otherwise write a clear
   message in the form `WH-<n>: <imperative summary>`. Take the Jira ID from the branch name,
   or ask me if it can't be found.
3. Commit normally. Never use `--no-verify`.

## Step 3: Push to my fork

`git push -u <fork-remote> <current-branch>`

- If the pre-push hook blocks the push, read the failure, fix the cause (or run `/sensor-and-fix`),
  and retry. Never bypass the hook or force push.
- Only push to the fork remote, never to upstream.

## Step 4: Open the PR on GitHub, inside my fork

Because this repo is a fork, `gh pr create` targets the upstream parent by default. That is NOT what I want.
Always pass the fork explicitly:

```
gh pr create \
  --repo <my-fork-owner>/<repo> \
  --base <base-branch> \
  --head <current-branch> \
  --title "WH-<n>: <summary>" \
  --body "<body>"
```

- `<my-fork-owner>/<repo>`: from the fork remote's URL (`git remote get-url <fork-remote>`).
- `<base-branch>`: `$ARGUMENTS`, else the fork's default branch
  (`gh repo view <my-fork-owner>/<repo> --json defaultBranchRef -q .defaultBranchRef.name`).
- Use `.github/pull_request_template.md` for the body if it exists. Otherwise write a short body:
  what changed, link to the story (WH-<n>), how it was verified (sensors/tests run), and
  anything the sensors can't judge that a reviewer should look at (error handling, scope, spec fit).
- Don't add reviewers, assignees, or labels unless I ask. Don't comment on any other PR or issue.

## Step 5: Report

Output only: branch name, commit hash and message, the target fork and base branch, and the PR URL.
Do not send any notification.

## Rules

- Never push to main/master, never force push, never `--no-verify`.
- Never open a PR against the upstream repository.
- If anything is ambiguous (remote, base branch, Jira ID), ask before acting.
