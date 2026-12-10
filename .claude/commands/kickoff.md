---
description: Kick off work on a Jira card — read it, move it to In Progress (or comment), save the story, and create a branch
argument-hint: <jira-issue-key, e.g. WH-12>
allowed-tools: AskUserQuestion, Bash, mcp__atlassian__getJiraIssue, mcp__atlassian__addCommentToJiraIssue, mcp__atlassian__getTransitionsForJiraIssue, mcp__atlassian__transitionJiraIssue
---

# Kickoff

Start work on the Jira issue: `$ARGUMENTS`

If `$ARGUMENTS` is empty, use AskUserQuestion to ask which issue key to kick off.

## Steps

1. **Read the issue.** Call `mcp__atlassian__getJiraIssue` for the issue key. Capture the key, title, description, acceptance criteria, type, priority, URL and current status.

2. **Check the status.**
   - If the status is **not** `In Progress`: call `mcp__atlassian__getTransitionsForJiraIssue`, find the transition to `In Progress`, and apply it with `mcp__atlassian__transitionJiraIssue`.
   - If the status is **already** `In Progress`: do not transition. Leave a comment with `mcp__atlassian__addCommentToJiraIssue` noting that a new attempt is starting (include the branch name once known, and today's date).

3. **Clarify.** If the story has ambiguities, missing acceptance criteria, or unclear scope, use AskUserQuestion to resolve them before saving. Don't guess, and don't ask about things that are clear.

4. **Save the story.** Write it as markdown to `./stories/wh-{id}-{desc}.md`, where `{id}` is the numeric part of the key and `{desc}` is a short lowercase kebab-case slug of the title. Follow the format of existing files in `./stories` (metadata table, summary, acceptance criteria) and include any clarifications gathered in step 3.

5. **Create the branch.** Run `git checkout -b wh-{id}-{desc}` using the same `{id}-{desc}`. The name must match `wh-<string>-<string>` (enforced by `scripts/branch-name-check.sh`). If the branch already exists, check it out instead of failing. Do not commit or push.

6. **Confirm and stop.** Report the branch name, the status action taken (transitioned or commented), and the story file path. Then stop; do not begin implementation.
