#!/usr/bin/env bash
# Fails if a build's client bundle contains secret material or secret env names.
# Usage: scan-bundle.sh [.next]   (run after `npm run build`)
# Prints only file names and the matched pattern NAME — never the matched value.
set -uo pipefail
DIR="${1:-.next}/static"
[ -d "$DIR" ] || { echo "ERROR: $DIR not found — build first" >&2; exit 2; }
HITS=0
for pat in 'PORTAL_PASSWORD' 'SESSION_SECRET' 'GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY' 'BEGIN PRIVATE KEY' '"private_key"' 'MOCK_PAYMENT_WEBHOOK_SECRET' 'iam.gserviceaccount.com'; do
  files=$(grep -rlF -- "$pat" "$DIR" 2>/dev/null || true)
  if [ -n "$files" ]; then echo "FOUND [$pat] in:"; echo "$files" | sed 's/^/  /'; HITS=1; fi
done
[ $HITS -eq 0 ] && echo "OK: no secret patterns in $DIR"
exit $HITS
