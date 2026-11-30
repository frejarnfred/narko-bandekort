#!/usr/bin/env bash
# Henter Leaflet fra npm og lægger det i public/vendor/, så appen ikke afhænger af en ekstern CDN (krav P2).
# Kør én gang lokalt før du åbner appen; GitHub-workflowet kører det automatisk.
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION=1.9.4
TMP=$(mktemp -d)
(cd "$TMP" && npm pack "leaflet@$VERSION" --silent >/dev/null && tar xzf "leaflet-$VERSION.tgz")
mkdir -p public/vendor
cp "$TMP/package/dist/leaflet.js" "$TMP/package/dist/leaflet.css" public/vendor/
cp -r "$TMP/package/dist/images" public/vendor/
rm -rf "$TMP"
echo "Leaflet $VERSION hentet til public/vendor/"
