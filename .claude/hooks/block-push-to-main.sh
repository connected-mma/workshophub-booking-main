#!/usr/bin/env bash
# PreToolUse hook (matcher: Bash): block `git push` that targets main.
# Each command segment (split on ; & | and newlines) is checked on its own, so
# "push" and "main" only count when they are in the same `git ... push ...` call
# and `main` is a standalone argument or refspec target (origin main, HEAD:main,
# refs/heads/main). Paths like /repo-main or workshophub-booking-main don't match.
COMMAND=$(jq -r '.tool_input.command')

while IFS= read -r segment; do
  if [[ "$segment" =~ (^|[[:space:]])git([[:space:]]|$) &&
    "$segment" =~ [[:space:]]push([[:space:]]|$) &&
    "$segment" =~ ([[:space:]:]|refs/heads/)main([[:space:]]|$) ]]; then
    echo "Direct push forbidden" >&2
    exit 2
  fi
done < <(printf '%s\n' "$COMMAND" | tr ';&|' '\n\n\n')

exit 0
