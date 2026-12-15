#!/usr/bin/env bash
# PreToolUse hook (matcher: Edit|Write|MultiEdit): require the REASONS canvas
# for the current story (spdd/prompt/WH-<n>-*.md) before any code file is edited.
# The story key comes from the branch name (wh-6-foo -> WH-6).
# Only guards code paths (api/src, api/tests, app/src); everything else is allowed.
# Exit 2 blocks the tool call and shows the message to Claude.

f=$(jq -r '.tool_input.file_path // empty')
[ -n "$f" ] || exit 0

root="${CLAUDE_PROJECT_DIR:-$(pwd)}"
rel="${f#"$root"/}"

case "$rel" in
  api/src/* | api/tests/* | app/src/*) ;;
  *) exit 0 ;;
esac

# Falls back to "any canvas" if the branch isn't wh-<key>-<slug> (e.g. detached HEAD).
branch=$(git -C "$root" rev-parse --abbrev-ref HEAD 2>/dev/null)
shopt -s nocaseglob nullglob
if [[ "$branch" =~ ^[wW][hH]-([A-Za-z0-9]+)- ]]; then
  key="WH-${BASH_REMATCH[1]}"
  files=("$root"/spdd/prompt/"$key"-*.md)
  need="spdd/prompt/$key-*.md (for branch $branch)"
else
  files=("$root"/spdd/prompt/*.md)
  need="spdd/prompt/*.md"
fi

[ ${#files[@]} -gt 0 ] && exit 0

echo "Blocked: no REASONS canvas found at $need. Create one first (/spdd-reasons-canvas) before editing code: $rel" >&2
exit 2
