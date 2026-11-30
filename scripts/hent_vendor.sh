#!/usr/bin/env bash
# Henter Leaflet og KU's webskrifter (Inter, EB Garamond) fra npm og lægger dem i public/vendor/,
# så appen ikke afhænger af eksterne CDN'er eller Google Fonts (krav P2).
# Kør én gang lokalt; GitHub-workflowet kører det automatisk.
set -euo pipefail
cd "$(dirname "$0")/.."
TMP=$(mktemp -d)
(cd "$TMP" && for p in leaflet@1.9.4 @fontsource/inter@5 @fontsource/eb-garamond@5; do npm pack "$p" --silent >/dev/null; done && for f in *.tgz; do mkdir -p "${f%.tgz}" && tar xzf "$f" -C "${f%.tgz}"; done)
mkdir -p public/vendor/fonts
cp "$TMP"/leaflet-*/package/dist/leaflet.js "$TMP"/leaflet-*/package/dist/leaflet.css public/vendor/
cp -r "$TMP"/leaflet-*/package/dist/images public/vendor/
cp "$TMP"/fontsource-inter-*/package/files/inter-latin-{400,600}-normal.woff2 public/vendor/fonts/
cp "$TMP"/fontsource-eb-garamond-*/package/files/eb-garamond-latin-400-normal.woff2 public/vendor/fonts/
cat > public/vendor/fonts.css <<'CSS'
@font-face { font-family: "Inter"; font-weight: 400; font-display: swap; src: url("fonts/inter-latin-400-normal.woff2") format("woff2"); }
@font-face { font-family: "Inter"; font-weight: 600; font-display: swap; src: url("fonts/inter-latin-600-normal.woff2") format("woff2"); }
@font-face { font-family: "EB Garamond"; font-weight: 400; font-display: swap; src: url("fonts/eb-garamond-latin-400-normal.woff2") format("woff2"); }
CSS
rm -rf "$TMP"
echo "Leaflet og skrifter hentet til public/vendor/"
