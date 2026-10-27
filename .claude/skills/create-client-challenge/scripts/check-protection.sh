#!/usr/bin/env bash
# External protection check: every URL must NOT return 200 to an anonymous visitor.
# Expected: 401, or 302/307 to vercel.com/login (Vercel Authentication).
# Usage: check-protection.sh <base-url> [more-base-urls...]
# Note: cloud sandboxes often cannot reach *.vercel.app from the shell — then do the same
# check with WebFetch (a redirect to vercel.com is returned, not followed) or a logged-out browser.
set -uo pipefail
PATHS=("/" "/portal" "/thank-you" "/privacy" "/api/portal/days" "/api/registration/status")
BAD=0
for base in "$@"; do
  for p in "${PATHS[@]}"; do
    out=$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' --max-time 15 "${base%/}$p" || echo "ERR")
    code=${out%% *}
    case "$code" in
      401|403) echo "OK    $code  ${base%/}$p" ;;
      302|307|308) if [[ "$out" == *vercel.com* ]]; then echo "OK    $out  ${base%/}$p"; else echo "CHECK $out  ${base%/}$p"; BAD=1; fi ;;
      ERR|000) echo "N/A   unreachable from here  ${base%/}$p"; BAD=2 ;;
      *) echo "OPEN! $code  ${base%/}$p"; BAD=1 ;;
    esac
  done
done
exit $BAD
