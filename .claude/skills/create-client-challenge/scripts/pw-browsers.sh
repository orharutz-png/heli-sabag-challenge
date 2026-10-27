#!/usr/bin/env bash
# Cloud sandboxes block Playwright browser downloads (cdn.playwright.dev → 403) but ship a
# preinstalled headless shell under /opt/pw-browsers with a different build number.
# This maps the build Playwright expects onto the preinstalled binary, without touching /opt.
# Usage (from the repo root):  eval "$(path/to/pw-browsers.sh)"   then   npm run test:e2e
# On a normal machine (Or's Mac) just run: npx playwright install chromium
set -euo pipefail
SRC_ROOT="${PW_PREINSTALLED:-/opt/pw-browsers}"
SRC=$(ls -d "$SRC_ROOT"/chromium_headless_shell-*/chrome-headless-shell-linux64 2>/dev/null | sort -V | tail -1 || true)
[ -n "$SRC" ] || { echo "echo 'pw-browsers: no preinstalled headless shell found; run npx playwright install chromium' >&2"; exit 0; }
REV=$(node -p "JSON.parse(require('fs').readFileSync('node_modules/playwright-core/browsers.json','utf8')).browsers.find(b=>b.name==='chromium-headless-shell').revision")
WANT="chromium_headless_shell-$REV"
DEST="${TMPDIR:-/tmp}/pw-browsers-mapped"
mkdir -p "$DEST/$WANT/chrome-linux"
for f in "$SRC"/*; do
  name=$(basename "$f"); [ "$name" = chrome-headless-shell ] && continue
  ln -sfn "$f" "$DEST/$WANT/chrome-linux/$name"
done
ln -sfn "$SRC/chrome-headless-shell" "$DEST/$WANT/chrome-linux/headless_shell"
touch "$DEST/$WANT/INSTALLATION_COMPLETE"
echo "export PLAYWRIGHT_BROWSERS_PATH='$DEST'"
