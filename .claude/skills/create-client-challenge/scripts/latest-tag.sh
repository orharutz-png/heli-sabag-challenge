#!/usr/bin/env bash
# Prints the latest approved template tag (highest vX.Y.Z on the template remote).
# Never trust a version number written in a document — run this.
# Usage: latest-tag.sh [template-remote-url]
set -euo pipefail
REMOTE="${1:-https://github.com/orharutz-png/challenge-factory-template}"
TAG=$(git ls-remote --tags --refs "$REMOTE" 'v*' \
  | awk '{print $2}' | sed 's#refs/tags/##' \
  | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | sort -V | tail -1)
if [ -z "$TAG" ]; then echo "ERROR: no vX.Y.Z tag found on $REMOTE" >&2; exit 1; fi
echo "$TAG"
