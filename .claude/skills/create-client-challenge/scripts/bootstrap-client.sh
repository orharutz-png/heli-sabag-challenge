#!/usr/bin/env bash
# Creates a local client repo from the latest template TAG (never a branch, the pilot or another client).
# Keeps template history so `npm run check:scope` can diff against the tag.
# Usage: bootstrap-client.sh <clientId> [parent-dir]
#   -> <parent-dir>/<clientId>-challenge on branch main + preview, remote "template" = template repo.
# Does NOT create the GitHub repo and does NOT push. Add "origin" afterwards.
set -euo pipefail
CLIENT_ID="${1:?usage: bootstrap-client.sh <clientId> [parent-dir]}"
PARENT="${2:-$(pwd)}"
[[ "$CLIENT_ID" =~ ^[a-z0-9]+(-[a-z0-9]+)*$ ]] || { echo "ERROR: clientId must be lowercase-kebab (got '$CLIENT_ID')" >&2; exit 1; }
REMOTE="https://github.com/orharutz-png/challenge-factory-template"
HERE="$(cd "$(dirname "$0")" && pwd)"
TAG="$("$HERE/latest-tag.sh" "$REMOTE")"
DEST="$PARENT/$CLIENT_ID-challenge"
[ -e "$DEST" ] && { echo "ERROR: $DEST already exists — refusing to overwrite" >&2; exit 1; }

git -c advice.detachedHead=false clone --quiet --branch "$TAG" "$REMOTE" "$DEST"
cd "$DEST"
git remote rename origin template
git checkout --quiet -b main
git branch preview
PKG_VERSION="v$(node -p "require('./package.json').version")"
[ "$PKG_VERSION" = "$TAG" ] || { echo "ERROR: package.json version $PKG_VERSION != tag $TAG (check:scope would break)" >&2; exit 1; }

echo "TEMPLATE_TAG=$TAG"
echo "CLIENT_REPO=$DEST"
echo "HEAD=$(git rev-parse --short HEAD)"
