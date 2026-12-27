#!/bin/sh
# Setzt Version und Datum in view-shell.js. Vor jedem PR nach main ausführen (Aufruf: sh version-setzen.sh).
# Schema v-<APP_MAJOR>.<y>.0 mit y = Commits auf origin/main + 1 (der kommende Squash-Merge).
set -e
cd "$(dirname "$0")"
git fetch -q origin main
major="$(sed -n 's/^const APP_MAJOR="\([^"]*\)".*/\1/p' view-shell.js)"
version="v-$major.$(( $(git rev-list --count origin/main) + 1 )).0"
datum="$(date +%Y-%m-%d)"
tmp="$(mktemp)"
sed -e "s/^const APP_VERSION=\"[^\"]*\"/const APP_VERSION=\"$version\"/" -e "s/^const BUILD_DATE=\"[^\"]*\"/const BUILD_DATE=\"$datum\"/" view-shell.js > "$tmp"
cat "$tmp" > view-shell.js
rm -f "$tmp"
echo "$version · $datum"
