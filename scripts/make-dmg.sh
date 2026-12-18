#!/bin/bash
# Builds Music Title Normalizer and packs it into a disk image, the same way here and in the release workflow.
# Usage: scripts/make-dmg.sh [output.dmg]
set -euo pipefail
cd "$(dirname "$0")/.."

VERSION="$(tr -d '[:space:]' < VERSION)"
DMG="${1:-dist/MusicTitleNormalizer-v${VERSION}.dmg}"
scripts/build-app.sh

mkdir -p dist
STAGING="$(mktemp -d dist/dmg.XXXXXX)"
trap 'rm -rf "$STAGING"' EXIT
ditto "dist/mac-arm64/Music Title Normalizer.app" "$STAGING/Music Title Normalizer.app"
ln -s /Applications "$STAGING/Applications"
cat > "$STAGING/README.txt" <<'TXT'
Music Title Normalizer - Installation

1. Drag Music Title Normalizer to the Applications folder.

2. Music Title Normalizer isn't notarized by Apple, so macOS blocks it the
   first time you open it. Go to System Settings > Privacy & Security and
   click Open Anyway. Or run this in Terminal:

     xattr -dr com.apple.quarantine "/Applications/Music Title Normalizer.app"

3. The first time you scan, macOS asks whether Music Title Normalizer may
   control Music. It needs this to read and rename your songs.

4. Later versions install from within the app:
   Music Title Normalizer > Check for Updates.
TXT

mkdir -p "$(dirname "$DMG")"
rm -f "$DMG"
hdiutil create -srcfolder "$STAGING" -volname "Music Title Normalizer" -fs HFS+ \
    -format UDZO -imagekey zlib-level=9 -ov "$DMG" > /dev/null
echo "Made $DMG"
