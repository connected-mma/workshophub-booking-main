#!/usr/bin/env bash
# Used by the implementer agent: allow Edit/Write only under api/src/ and api/prisma/.
FILE=$(jq -r '.tool_input.file_path // empty')
ROOT="${CLAUDE_PROJECT_DIR:-$(pwd)}"
REL="${FILE#"$ROOT"/}"
case "$REL" in
  api/src/* | api/prisma/*)
    if [[ "$REL" == *..* ]]; then
      echo "implementer may not use '..' in paths: $FILE" >&2
      exit 2
    fi
    exit 0
    ;;
esac
echo "implementer may only edit api/src/ and api/prisma/ (got: $FILE)" >&2
exit 2
