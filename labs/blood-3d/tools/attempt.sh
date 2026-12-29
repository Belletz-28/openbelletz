#!/bin/sh
# Run one Blood command and append its full output to ATTEMPTS.raw.log, local paths removed.
cd "$(dirname "$0")/.." || exit 1
here=$(pwd); repo=$(cd ../.. && pwd)
tmp=$(mktemp)
start=$(date +%s%N)
"$@" >"$tmp" 2>&1; rc=$?
ms=$(( ($(date +%s%N) - start) / 1000000 ))
n=$(( $(grep -c '^=== attempt ' ATTEMPTS.raw.log 2>/dev/null || true) + 1 ))
{
  echo "=== attempt $n | exit $rc | ${ms} ms | $*"
  sed -e "s|$here|.|g" -e "s|$repo|<repo>|g" -e "s|$HOME|~|g" "$tmp"
} | tee -a ATTEMPTS.raw.log
rm -f "$tmp"
exit $rc
