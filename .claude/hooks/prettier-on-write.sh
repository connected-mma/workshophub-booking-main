#!/usr/bin/env bash
# PostToolUse hook (matcher: Write|Edit): format the edited file with Prettier.
# Reads the hook JSON from stdin. Runs from the file's directory so the
# package-local Prettier (api/ or app/) and the root .prettierrc are used.
# Never blocks: failures are swallowed.

f=$(jq -r '.tool_response.filePath // .tool_input.file_path // empty')
[ -n "$f" ] && [ -f "$f" ] || exit 0

cd "$(dirname "$f")" && npx prettier --write --ignore-unknown "$f" 2>/dev/null || true
exit 0
