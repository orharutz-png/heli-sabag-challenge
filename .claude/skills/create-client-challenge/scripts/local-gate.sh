#!/usr/bin/env bash
# Local quality gate for a client repo. Must pass before any push to `preview`.
# Usage (from the client repo root): local-gate.sh [--skip-install]
# Logs go to a temp dir OUTSIDE the repo (an untracked folder would fail check:scope).
set -uo pipefail
LOG="${GATE_LOG_DIR:-$(mktemp -d)}"
echo "logs: $LOG"
step() {
  local name="$1"; shift
  if "$@" >"$LOG/$name.log" 2>&1; then echo "PASS  $name"; else echo "FAIL  $name  (see $LOG/$name.log)"; FAILED=1; fi
}
FAILED=0
[ "${1:-}" = "--skip-install" ] || step install npm ci --no-audit --no-fund
step validate-config npm run validate:config
step check-scope     npm run check:scope
step verify          npm run verify          # lint + typecheck + unit/integration + build
step secrets-scan-pre "$(dirname "$0")/scan-bundle.sh" .next   # the client-profile build, before e2e rebuilds anything
# Cloud sandbox: browser downloads are blocked — map the preinstalled headless shell.
if [ -z "${PLAYWRIGHT_BROWSERS_PATH:-}" ] && [ -d /opt/pw-browsers ]; then eval "$("$(dirname "$0")/pw-browsers.sh")"; fi
step e2e             npm run test:e2e        # includes client.contract + progress suites
echo "---"
APP_ENV=production CONFIG_PROFILE=client npm run --silent check:readiness >"$LOG/readiness.log" 2>&1
echo "READINESS (expected to list BLOCKERS for a Preview-stage site):"
sed -n '1,40p' "$LOG/readiness.log"
exit $FAILED
