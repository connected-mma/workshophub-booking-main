#!/usr/bin/env bash

# Blocks raw SQL calls in api/src (SQL injection risk).
# Use Prisma's typed query API through the service layer instead.
# Usage: scripts/no-raw-sql.sh [dir ...]   (default: api/src)

set -euo pipefail

if [[ $# -gt 0 ]]; then
  TARGETS=("$@")
else
  TARGETS=("api/src")
fi

# Prisma raw APIs (tagged templates and function calls) and raw-SQL helpers.
PATTERN='\$(queryRaw|queryRawUnsafe|executeRaw|executeRawUnsafe)\b|Prisma\.(sql|raw|join|empty)\b|\bsql\.raw\b'

echo "Checking for raw SQL usage in: ${TARGETS[*]}..."

if MATCHES=$(grep -rnE --include='*.ts' --include='*.tsx' --include='*.js' "$PATTERN" "${TARGETS[@]}" 2>/dev/null); then
  echo "❌ Raw SQL check failed! Raw SQL calls are not allowed:" >&2
  echo "$MATCHES" >&2
  echo "Use Prisma's typed client API (findMany, create, ...) in api/src/services/ instead." >&2
  exit 1
fi

echo "✅ No raw SQL calls found."
